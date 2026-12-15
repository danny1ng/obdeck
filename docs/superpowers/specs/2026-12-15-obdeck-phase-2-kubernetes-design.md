# OBDeck Phase 2.2: Kubernetes

Status: approved
Date: 2026-12-15

## Purpose

Run web app, API and database in Kubernetes, first on a developer machine. The public server
on Hetzner follows as a separate step and reuses everything except the cluster itself.

For the load of this project a single server without Kubernetes would be enough. It is used
to practise and show how such a system is operated.

## Tools

| Tool | Responsibility |
|---|---|
| k3d | Local cluster in Docker, the same k3s as on a server |
| Terraform | What the cluster needs before the app: database operator, database, credentials |
| Helm | The application: web, API, migrations, scheduled cleanup |

Two commands lead to a running system: `pnpm k8s:up` and `pnpm k8s:deploy`.

## Application

- **One address.** The ingress sends `/api` to the API and everything else to the web app, so
  the session cookie needs no CORS.
- **Two copies** of web and API. A new version starts and becomes ready before an old one
  stops. A stopping pod keeps serving until the ingress has noticed.
- **Migrations** run as a job before each release. If it fails, the old version stays. Changes
  to the schema must therefore work with the previous version of the API as well.
- **Cleanup** of expired demo workshops and sessions runs every hour.

## Database

CloudNativePG runs PostgreSQL 18 inside the cluster. A managed database would be simpler to
operate, but costs more and hides the interesting part. Backups are not part of this step and
must exist before real customer data is stored.

- The operator creates the owner and its password. Only the migration job receives them.
- The API uses the restricted role `obdeck_app`; Terraform generates its password.
- Connections are encrypted, and the server certificate is verified.
- A network policy admits only labelled pods and the operator.

## Containers

Non-root user, read-only file system, no Linux capabilities, no service account token, memory
limits. Images contain only what is needed at run time.

## Testing

`pnpm k8s:check` verifies the installed system: demo sign-in in a browser, secure cookie,
database refused for pods without permission, and an update under constant requests without a
single failure. CI creates a cluster and runs the same check on every push.

## Out of scope

Public server, TLS certificates, monitoring, autoscaling, backups, image registry.
