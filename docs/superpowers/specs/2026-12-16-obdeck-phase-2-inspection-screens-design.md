# OBDeck Phase 2.3a: Inspection Screens

Status: approved
Date: 2026-12-16

## Purpose

Turn the live dashboard into a workplace: find or add a car, record mileage and complaint,
take measurements, write the result. It is the first part of the app that uses the API.

Part 2.3 is split. This document covers the workplace. Reading the VIN, trouble codes and
freeze frames, and the guided battery check follow as part 2.3b.

## Scope

In scope: sign-in and demo workshop, list of inspections with vehicle search, new vehicle and
customer, inspection in three steps, vehicle page with the battery history, API additions.

Out of scope: work without a network, printing and sharing, photos, account management.

## Screens

| Path | Content |
|---|---|
| `/workshop` | Recent inspections, vehicle search, "New inspection" |
| `/workshop/new` | Pick a vehicle, or add customer and vehicle in one form |
| `/workshop/inspections/:id/intake` | Mileage, complaint |
| `/workshop/inspections/:id/live` | Dashboard, "Save readings" |
| `/workshop/inspections/:id/result` | Saved readings with ratings, conclusion, "Complete" |
| `/workshop/vehicles/:id` | Vehicle and customer data, battery voltage over time, inspections |

Without a session, every path below `/workshop` shows the sign-in form and continues where the
user was afterwards. A customer may look at the screen during an inspection, so its three
steps never show other customers.

GitHub Pages has no API. The build configuration `without-api` leaves the workshop out.

## Measurements

An inspection carries a list with at most one entry per signal:

| Field | Content |
|---|---|
| `signal` | `battery`, `alternator`, `coolant`, `rpm`, `load`, `map`, `maf`, `stft1`, `ltft1` |
| `value` | Number in the unit of the signal |
| `takenAt` | Time of the measurement, not of saving |
| `source` | `adapter` or `emulator` |

- "Save readings" takes only values that are current. `battery` is the voltage before the
  engine started, `alternator` the voltage while it runs.
- Saving again replaces the signals that were measured again and keeps the others.
- Emulated values are marked as simulated wherever they appear. The API refuses them with
  `422 simulated_data` unless the workshop is a demo.
- They are stored as JSON inside the inspection, so one request saves everything and can be
  repeated without harm.

## Saving drafts

Changes are saved one second after the last one, one request at a time. The header shows the
state.

| Situation | Behaviour |
|---|---|
| Network or server error | Try again every five seconds, warn before closing the tab |
| Changed elsewhere (`409`) | Ask which version to keep; nothing is sent until then |
| Signed out (`401`) | Show the sign-in form, keep the changes, continue after sign-in |
| Refused (`400`, `404`, `422`) | Say so and stop |

Unsaved changes survive leaving the page inside the app, not closing the tab.

A completed inspection is read-only until it is reopened.

## API additions

- Vehicles have an `engine`, free text such as `1.6 TDI CAYC`.
- `GET /vehicles?search=` finds part of the plate, VIN, make, model or customer name. Spaces
  and hyphens in plates do not matter.
- Vehicles include the `customerName`. Entries of `GET /inspections` include `vehicle`
  (make, model, plate) and `customerName`.
- `POST /vehicles` accepts `customer` instead of `customerId` and adds both or neither.

## Testing

- API: integration tests for search, adding both records at once, measurements, the refusal of
  simulated values, isolation between workshops.
- Web: unit tests for saving drafts and for taking measurements.
- Browser tests of the whole flow against the installed system in the cluster, including
  accessibility.

## Done when

A visitor opens the demo workshop, adds a car, saves readings from the emulator, completes the
inspection and finds it on the vehicle page, in German, English and Russian.
