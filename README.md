# OBDeck

Browser-based OBD2 dashboard via Web Bluetooth.

**[Open the demo](https://danny1ng.github.io/obdeck/#/demo)** (emulated car, no hardware needed)

![OBDeck dashboard with dials for engine speed and system voltage](docs/images/dashboard.png)

> Tested with the built-in emulator. Verification with a real adapter is pending.

## What it does

- Shows live engine data on a laptop, readable from two meters away
- Separates battery and alternator: resting voltage before the start, charging voltage after
- Charts the last 60 seconds of engine speed, load and voltage
- Makes lost connections obvious: old values are dimmed and labelled, never shown as live
- Speaks German, English and Russian

In the demo you can switch off the ignition and unplug the adapter to see how the app
reacts. `V` switches between gauges and charts, `F` toggles full screen.

## Workshop

With the API running, the app also keeps records: find a car by plate, VIN or name, note
mileage and complaint, save the readings from the dashboard, write the conclusion.

![Page of a vehicle with its battery voltage over three visits](docs/images/vehicle.png)

- Drafts save themselves, keep trying without a connection, and ask when the same inspection
  was changed on another device.
- Trouble codes from the car: stored, pending and permanent lists, freeze frame, readiness
  self-tests and the VIN, which is compared with the vehicle. Frequent codes get a plain
  description in all three languages; others are named by system only, never guessed.
- Battery check in four steps (rest, start, charging, with consumers), rated against common
  thresholds. It is an indication, not a load test.
- Values from the emulator are marked as simulated. Outside a demo workshop the API refuses
  them.
- Reports: a completed inspection becomes a self-contained HTML page and a PDF (pdfkit with
  DejaVu fonts, German, English or Russian). A background worker builds them from a queue
  in PostgreSQL; a share link with a random token expires after 7, 30 or 365 days or can be
  revoked, and shows only the fields of the report.
- Import from text: paste a report of another diagnostic tool, review what was recognized
  (VIN, trouble codes, measurements, date), tick what belongs in the inspection and save it.
  Unrecognized lines are shown and never stored. Imported values are labelled as such.
- Works offline: a service worker keeps the app, IndexedDB keeps drafts and pending changes,
  cached reads fill the lists. Changes are sent once the network is back. A new inspection
  can be started offline; new customers and vehicles still need the server.

These pages need a server, so they are not part of the demo on GitHub Pages. Run them
[locally](#development).

## Read-only by design

The protocol layer sends only commands from a fixed allowlist. OBDeck cannot clear
trouble codes, control components or write to an ECU, whatever the UI does. It also
writes only to a Bluetooth channel it recognizes, never to an unknown one.

## Why Web Bluetooth

A technician opens a link and connects. There is no app to install and no driver, and
vehicle data stays on the laptop. The price is browser support: see
[Limitations](#limitations).

## Architecture

```mermaid
flowchart LR
  Car -- OBD2 --> Adapter[ELM327 adapter]
  Adapter -- Bluetooth LE --> WB[WebBluetoothTransport]
  Emulator[EmulatorTransport] --> T
  WB --> T([Transport])
  subgraph obd-core
    T --> Client[ElmClient: queue, timeouts]
    Client --> Session[ObdSession: PID detection, polling]
  end
  Session --> Store[Signals]
  Store --> UI[Angular dashboard]
```

| Path                    | Purpose                                                           |
| ----------------------- | ----------------------------------------------------------------- |
| `apps/web`              | Angular app and Web Bluetooth transport                           |
| `apps/api`              | NestJS API with PostgreSQL                                        |
| `packages/contracts`    | Schemas shared by API and web app                                 |
| `packages/obd-core`     | Command queue, parsers and session, independent of the browser UI |
| `packages/elm-emulator` | ELM327 adapter and car emulated at byte level                     |

The emulator replaces only the Bluetooth link. Demo, tests and real use run through the
same queue and parsers.

## How the ELM327 layer works

An ELM327 adapter is a serial device with one rule: send a command, then wait for the
`>` prompt. Answers arrive in arbitrary Bluetooth packets, mixed with echoes and progress
messages.

1. `ElmClient` sends one command at a time and collects packets until the prompt.
2. After a timeout it waits for the late answer and discards it. Otherwise that answer
   would be taken for the next command's.
3. `parseResponse` accepts a value only if its mode and PID match the request.
4. `ObdSession` asks the car which PIDs it supports and polls fast-changing values more
   often than slow ones.

## Development

Requires Node.js 24.15 or newer and pnpm.

```bash
pnpm install
pnpm dev
pnpm test       # unit and integration tests
pnpm e2e        # browser tests, first run: pnpm --filter @obdeck/web exec playwright install chromium
```

### API

The API stores customers, vehicles and inspections for the workshop pages. The dashboard
works without it. Docker is required, also for `pnpm test`.

```bash
cp apps/api/.env.example apps/api/.env
pnpm db:up      # PostgreSQL in Docker, migrated to the latest version
pnpm dev:api    # documentation at http://localhost:3000/api/docs/
```

Open the documentation page and run `POST /api/auth/demo` first. It creates a temporary
workshop with fictional data. `pnpm api:task create-user <e-mail> <workshop>` adds a
permanent account.

## Running in Kubernetes

The whole system runs in a local k3s cluster. Docker and `kubectl` are required.

```bash
pnpm k8s:tools    # k3d, Helm and Terraform into ~/.local/bin (Linux x86-64)
pnpm k8s:up       # cluster, database operator, database
pnpm k8s:deploy   # build images and release them to http://obdeck.localhost:8080
pnpm k8s:check    # verify the running system
pnpm k8s:down     # delete the cluster and its data
```

```mermaid
flowchart LR
  Visitor --> Ingress
  Ingress -- / --> Web[web, 2 pods]
  Ingress -- /api --> API[api, 2 pods]
  API -- restricted role --> DB[(PostgreSQL)]
  Migrate[migration job] -- owner --> DB
  Cleanup[hourly cleanup] -- restricted role --> DB
```

Terraform installs what the cluster needs, Helm releases the application. For this load a
single server would do; Kubernetes is here to show how such a system is operated.

`k8s:check` also runs in CI. It tests what is easy to claim and easy to get wrong:

- All pods are replaced under constant requests, and not one request may fail.
- Only labelled pods reach the database.
- The demo sign-in works in a browser, with a `Secure` host cookie.

A failed migration stops the release before the running version is touched.

## Operations

`pnpm k8s:deploy` also installs the local operational stack through values in
`infra/charts/obdeck/values-local.yaml`:

- **Monitoring:** kube-prometheus-stack (Prometheus, Alertmanager, Grafana). API and worker
  serve Prometheus metrics on their own port 9460, scraped by ServiceMonitors. Alert rules
  cover API down, 5xx rate, latency, database down, failed backups. A Grafana dashboard is
  provisioned from a ConfigMap. `kubectl --context k3d-obdeck -n monitoring port-forward
svc/obdeck-monitoring-grafana 3001:80` opens it (user `admin`, password from the secret
  `obdeck-monitoring-grafana`, key `admin-password`).
- **Autoscaling:** HorizontalPodAutoscaler for API (2 to 4 replicas, CPU 60%) and web
  (2 to 3, CPU 70%). The worker stays at one replica: jobs are claimed exclusively.
- **Backups:** RustFS in namespace `backup` is the S3 store; CloudNativePG streams WAL and
  takes a daily base backup at 02:30, keeping 14 days. `pnpm k8s:backup-check` proves it:
  it writes a canary row, takes a fresh backup, restores it into a temporary cluster and
  verifies the canary. A real server restores by creating a new CNPG `Cluster` with
  `bootstrap.recovery` and pointing the API at it.

## How the API protects data

- **PostgreSQL separates the workshops, not only the code.** Row level security hides
  foreign records even if a query forgets to filter. The API's database role cannot bypass
  it, and foreign keys include the workshop.
- **Repeating a save is harmless.** The browser creates the inspection id and names the
  revision it worked on. A lost answer can be retried; an outdated change gets `409` instead
  of overwriting newer data.
- **One contract for both sides.** The Zod schemas in `packages/contracts` validate requests,
  type the code and generate the OpenAPI description. A test compares them with the routes.

Design decisions: [phase 1, dashboard](docs/superpowers/specs/2026-12-15-obdeck-phase-1-design.md),
[API](docs/superpowers/specs/2026-12-15-obdeck-phase-2-api-design.md),
[Kubernetes](docs/superpowers/specs/2026-12-15-obdeck-phase-2-kubernetes-design.md),
[Angular](docs/superpowers/specs/2026-12-16-obdeck-angular-design.md),
[inspections](docs/superpowers/specs/2026-12-16-obdeck-phase-2-inspection-screens-design.md),
[diagnosis](docs/superpowers/specs/2026-12-16-obdeck-phase-2-diagnosis-design.md),
[offline and import](docs/superpowers/specs/2026-12-16-obdeck-phase-2-offline-import-design.md),
[reports](docs/superpowers/specs/2026-12-16-obdeck-phase-3-reports-design.md),
[operations](docs/superpowers/specs/2026-12-16-obdeck-phase-4-operations-design.md).

## Limitations

- Web Bluetooth works in Chrome and Edge on macOS, Windows and Android. Safari, Firefox
  and all iOS browsers are not supported.
- Only standard OBD2 engine data is available, not manufacturer-specific modules.
- The adapter accepts one connection at a time. Close other apps first.
- Voltage is measured at one point, the OBD socket. It counts as battery voltage with the
  engine off and as alternator voltage with the engine running. It does not replace a load
  test.

## Roadmap

1. Public server for the API
2. Inspections: offline sync
3. Branded customer reports
4. Operations: monitoring, backups, autoscaling

## Disclaimer

This project is not affiliated with any adapter or diagnostic app manufacturer. It uses
the standard OBD2 and ELM327 command sets.
