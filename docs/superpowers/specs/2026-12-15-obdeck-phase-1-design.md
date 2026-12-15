# OBDeck Phase 1: Core, Emulator and Live Dashboard

Status: approved
Date: 2026-12-15

## Purpose

OBDeck is a browser-based workspace for mobile car diagnostics. It shows live
vehicle data on a laptop during a customer visit and, in later phases, stores
inspections and produces a branded report.

Phase 1 delivers a public demo that needs no hardware, and live data from a real
ELM327 adapter over Bluetooth LE.

## Roadmap

Each phase gets its own spec and can be shown on its own.

1. **Core and dashboard** (this document).
2. **Inspections and first deployment:** NestJS API, PostgreSQL with Drizzle,
   authentication, step-by-step inspection, VIN, trouble codes, freeze frame,
   battery check, offline-first sync. Import of third-party diagnostic reports
   from pasted text, with a review step before saving. A basic Kubernetes
   deployment provisioned with Terraform.
3. **Reports:** background worker and queue, branded report as a web page and
   PDF, share link with a random token and an expiry date.
4. **Operations:** monitoring, autoscaling, backups and a tested restore.

Phases 2 to 4 are direction, not commitments of this spec.

## Scope

In scope:

- pnpm monorepo with the web app, protocol package and emulator
- Connection to an ELM327 adapter through Web Bluetooth
- Emulated adapter and vehicle for demo mode and tests
- Fullscreen dashboard
- BLE Explorer for debugging adapters
- German, English and Russian UI
- CI and deployment to GitHub Pages

Out of scope: backend, accounts, trouble codes, VIN, battery check, reports,
recording, export, PWA, and everything that changes vehicle state.

## Safety rules

1. **Read-only by design.** The app never clears trouble codes, controls
   components, codes modules or writes to an ECU.
2. **Allowlist in the protocol layer.** A command that is not on the list cannot
   reach the transport, whatever the UI does.
3. **No raw command input** anywhere, including the Explorer.
4. **Write only to a known channel.** The app writes only to the characteristic
   named in a matching adapter profile. It never probes unknown characteristics,
   because one of them may be a firmware update channel.
5. **No fake live data.** Demo mode always shows a `DEMO` label. Stale values are
   visibly marked.

Phase 1 allowlist:

| Group | Commands |
|---|---|
| Initialization | `ATZ`, `ATE0`, `ATL0`, `ATS0`, `ATH0`, `ATSP0` |
| Adapter info | `ATI`, `AT@1`, `ATRV` |
| Supported PIDs | `0100`, `0120`, `0140` |
| Live data | Mode `01` PIDs listed under "Live data" |

`ATPP` and every other command are rejected.

## Structure

```
apps/web                React + Vite app, Web Bluetooth transport
packages/obd-core       Commands, queue, parsers, polling
packages/elm-emulator   Emulated adapter and vehicle
```

`obd-core` has no React, DOM or Bluetooth dependency, so the API can reuse it in
phase 2. `elm-emulator` implements the `Transport` interface from `obd-core`.

Stack: TypeScript (strict), React, Vite, Zustand, Tailwind, Vitest, Playwright,
Oxlint, Prettier, GitHub Actions. Dependencies use the latest stable releases at the
time they are added; the lockfile pins them. TypeScript stays on the latest 6.x release,
because much of its tooling does not support version 7 yet.

## Transport

```ts
interface Transport {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  write(data: Uint8Array): Promise<void>;
  onData(listener: (chunk: Uint8Array) => void): () => void;
  onDisconnect(listener: () => void): () => void;
}
```

### WebBluetoothTransport

Web Bluetooth exposes only services declared in `optionalServices`. Adapter
profiles hold the known UUIDs:

| Service | Notify | Write | Status |
|---|---|---|---|
| `0x18F0` | `0x2AF0` | `0x2AF1` | Reported for Vgate iCar Pro BLE 4.0; write role to be verified |
| `0xFFF0` | `0xFFF1` | `0xFFF2` | Common on ELM327 BLE adapters |
| `0xFFE0` | `0xFFE1` | `0xFFE1` | Common on ELM327 BLE adapters |

A profile is used only if its characteristics exist and have the expected notify
and write properties. Otherwise the connection fails with "unsupported adapter"
and nothing is written.

A Web Lock allows one OBDeck tab at a time to use a real adapter. A second tab
explains why it cannot connect.

### EmulatorTransport

Behaves like an adapter at byte level: it receives `010C\r` and returns
`410C1AF8\r\r>`. The same queue and parsers therefore run in demo mode, tests and
real use.

Scenarios: a looped drive (the demo), an unsupported PID, fragmented packets, a
command timeout and a connection loss. The ignition can be switched at any time. Vehicle data is synthetic in phase 1. A
recorded drive can later become another scenario.

## Protocol layer

**Queue**

- One command at a time. A response ends with `>`.
- Timeouts: 5 s for `ATZ`, 15 s for the first `0100` (protocol search), 2 s for
  everything else.
- After a timeout the queue waits up to 2 s more for `>`, so a late response is
  never matched to the next command. If it arrives, the command is retried once.
  If it does not, the session fails and the user is offered a reconnect.
- A disconnect rejects the current command and all queued ones.

**Parsing**

- Buffers BLE fragments; removes echo, whitespace and null bytes.
- Recognizes `SEARCHING...`, `NO DATA`, `STOPPED`, `?`, `UNABLE TO CONNECT`,
  `CAN ERROR` and `BUS INIT` errors as typed results.
- Accepts a value only if the response mode and PID match the request.
- If several ECUs answer, supported-PID masks are combined with OR, and the first
  valid value is used for live data.

**Connection sequence**

1. `ATZ`, `ATE0`, `ATL0`, `ATS0`, `ATH0`, `ATSP0`
2. `ATI`, `ATRV`
3. `0100`, then `0120` and `0140` if the previous mask announces them
4. Start polling supported PIDs

If `0100` fails, the adapter stays connected. The UI shows the voltage and asks
the user to switch on the ignition and retry.

## Live data

| Value | Command | Priority |
|---|---|---|
| Engine speed | `010C` | Fast |
| Vehicle speed | `010D` | Fast |
| Engine load | `0104` | Fast |
| Throttle | `0111` | Fast |
| Intake pressure (MAP) | `010B` | Medium |
| Air flow (MAF) | `0110` | Medium |
| Short-term fuel trim, bank 1 | `0106` | Medium |
| Long-term fuel trim, bank 1 | `0107` | Medium |
| Coolant temperature | `0105` | Slow |
| Voltage at the connector | `ATRV` | Slow |

Each cycle polls all fast values. Medium values run every 4th cycle and slow
values every 10th. Actual rates depend on the adapter and are measured on the
Vgate, not promised here.

- A PID that returns `NO DATA` three times in a row is no longer polled in that
  session.
- A value is stale when older than 3 s (fast), 10 s (medium) or 20 s (slow), and
  immediately after a disconnect.

Zustand stores connection status and the latest value per PID with a timestamp.
The UI renders at most 10 updates per second.

## Screens

Routes use the URL hash, because GitHub Pages cannot serve deep links.

**Start** (`#/`): Connect adapter, Demo, language switch. Browsers without Web
Bluetooth see which browsers work, and Demo stays available.

**Dashboard** (`#/demo`, `#/live`): dark instrument panel for a laptop in landscape,
with a fullscreen mode and digits readable from 2 m. `#/demo` opens the demo
directly, so it can be linked. Two views share the same data:

- **Gauges** (default, for the customer): dials for engine speed and alternator voltage,
  battery voltage and coolant temperature between them. Voltage has a dial because the
  car usually stands still during an inspection and charging is checked on almost every
  visit.
- **Charts** (for the technician): large values and the last 60 seconds of engine
  speed, voltage and engine load.

Both show the remaining values in a row below. `V` switches the view, `F` toggles
fullscreen. Unsupported values are hidden. After a connection loss the last values
are dimmed and labelled as outdated. In demo mode the ignition can be switched off and
the adapter unplugged to show these states.

The adapter measures one point, the system voltage. The app shows it as two values:

- **Alternator:** only while the engine runs. 13.5 to 14.8 V is charging, above is
  overcharging, 12.5 to 13.5 V may be smart charging, below is too little.
- **Battery:** measured only with the engine off and kept after the start for comparison.
  The voltage drop while starting is ignored. The value is not rated; that belongs to the
  battery check. It is cleared on reconnect, because the adapter may be in another car.

The demo begins with the engine off and starts it after a few seconds.

Fonts are bundled with the app, not loaded from third parties.

**Explorer** (`#/debug`): lists the accessible services and characteristics with
their properties, names the matched profile, and runs `ATI`, `AT@1`,
`ATRV` and `0100` with raw responses. The log can be saved as JSON. It states that services outside
the known profiles are invisible to Web Bluetooth and points to nRF Connect.

All text goes through i18n. German is the default; the choice is remembered.
Controls work by keyboard, and text contrast meets WCAG AA.

## Testing

- **Vitest:** formulas with boundary values, PID masks, response parsing, queue
  order, timeouts, late responses, disconnects and allowlist rejection.
- **Integration:** the full connection sequence against each emulator scenario.
- **Playwright:** demo opens and values change, connection loss marks values as
  stale, unsupported browser message, language switch.
- **Manual on a real car,** stationary: connect the Vgate, check `ATI`, `ATRV` and
  `0100`, compare values with another app, unplug the adapter while connected.

CI runs lint, type check, unit tests, build and Playwright.

## Adapters

Development uses the Vgate iCar Pro BLE 4.0. The MUCAR BT200 Max is not connected
to OBDeck in phase 1.

## Done when

- The demo works at a public HTTPS URL without hardware.
- CI passes and the tests above exist.
- The README covers the purpose, architecture, safety rules, limitations and a
  disclaimer: not affiliated with any adapter or app manufacturer.
- The Vgate shows live data from a real car. A hardware delay does not block
  publishing the demo.
