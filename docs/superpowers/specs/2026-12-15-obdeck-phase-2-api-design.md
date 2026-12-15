# OBDeck Phase 2.1: API and Database

Status: approved
Date: 2026-12-15

## Purpose

Store customers, vehicles and inspections for several workshops, each seeing only its own
data. This is the first of four parts of phase 2:

1. **API and database** (this document)
2. Kubernetes deployment with Terraform
3. Inspection screens: VIN, trouble codes, freeze frame, battery check
4. Offline work and import of third-party reports from text

## Scope

In scope: NestJS API, PostgreSQL schema and migrations, sign-in, demo workspaces, OpenAPI
page, tests against a real database, CI.

Out of scope: screens, roles within a workshop, registration, measurements, trouble codes,
photos, reports. The live data keeps working without the API.

## Structure

```
apps/api              NestJS application and command line tasks
packages/contracts    Zod schemas shared by API and web app
compose.yaml          PostgreSQL for development
```

Vite builds the API, as it does the web app, so development, tests and production use the
same compiler. The Nest CLI is not used because it requires TypeScript 6.

## Data model

| Table | Content |
|---|---|
| `workshops` | Name; demo workshops have an expiry date |
| `users` | E-mail, Argon2id password hash, workshop |
| `sessions` | SHA-256 hash of the token, workshop, optional user, expiry date |
| `customers` | Name, phone, e-mail, note |
| `vehicles` | Customer, VIN, plate, make, model, year |
| `inspections` | Vehicle, status, mileage, complaint, conclusion, revision |

Deleting a customer deletes the vehicles and inspections. A VIN is unique within a workshop.

## Isolation between workshops

- `customers`, `vehicles` and `inspections` carry a `workshop_id` and are protected by
  PostgreSQL row level security. The API connects with a role that cannot bypass it.
- Each request runs in a transaction that sets the workshop. Without it no row is visible.
- Foreign keys include the workshop. Reference checks ignore row level security, so a plain
  key would allow linking to another workshop's record.
- Records of other workshops answer `404`, so their existence is not revealed.

## Saving inspections

The browser creates the inspection id and sends `PUT /api/inspections/:id` with the
revision its changes are based on.

| Situation | Result |
|---|---|
| New id, base revision 0 | Created, revision 1 |
| Base revision is current | Updated, revision + 1 |
| Same content as stored | Unchanged, success; a repeated request is harmless |
| Base revision is outdated | `409` with the stored version, nothing is overwritten |
| Unknown id, base revision above 0 | `404`, it was deleted |

## Sign-in

- Server-side sessions in an `HttpOnly`, `SameSite=Lax` cookie, `Secure` in production.
- No registration. `create-user` adds an account from the command line.
- Sign-in attempts are limited per address. Unknown e-mail and wrong password give the same
  answer and take the same time.
- State-changing requests are accepted only from the web app and from the API's own pages.

**Demo:** `POST /api/auth/demo` creates a workshop with fictional data for this visitor only.
It expires after 24 hours; the `cleanup` task deletes it.

## Errors

Responses follow RFC 9457 (`application/problem+json`) with a stable `code`. Unexpected
errors are logged and answered without details.

## Testing

Integration tests run against PostgreSQL in a container: every endpoint, reading and writing
across workshops, repeated and conflicting saves, sign-in, expiry, foreign origins. One test
checks that each table with a `workshop_id` is protected or deliberately exempt.

## Done when

- Two commands start database and API locally.
- The OpenAPI page documents every endpoint.
- CI runs the API tests and fails if the schema and migrations differ.
