# OBDeck Phase 2.3b: Trouble Codes and Battery Check

Status: approved
Date: 2026-12-16

## Purpose

Read from the car what an inspection needs besides live values: VIN, trouble codes, freeze
frame and readiness. Guide the technician through a battery check.

Out of scope: clearing codes, manufacturer-specific modules, load test of the battery.

## Commands

Only reading services are added to the allowlist:

| Command | Content |
|---|---|
| `0101` | Warning light, number of codes, readiness |
| `0131` | Distance since the codes were cleared |
| `03`, `07`, `0A` | Stored, pending and permanent codes |
| `020200`, `02xx00` | Code and values of the freeze frame |
| `0902` | VIN |

Service `04`, which clears codes, stays off the list, and a test keeps it off.

## Reading reliably

A wrong code is worse than none, so anything doubtful counts as "could not be read":

- Long answers arrive in numbered frames. They are used only if complete and in order. If two
  control units answer at the same time, their frames cannot be told apart without headers;
  such an answer is refused.
- CAN cars send the number of codes, older ones do not. The length of the answer tells which
  format it is.
- "No data" means "no stored codes" only if `0101` reports zero codes as well.
- A list that the car does not offer is shown as not supported, not as empty.

## Screens

The inspection gets two more steps: intake, live data, **battery**, **trouble codes**, result.

**Trouble codes.** One button reads everything. Shown are the warning light, the three lists,
the freeze frame, and readiness. Frequent codes are described in German, English and Russian.
For others the app names the affected system and does not guess a cause. The VIN is compared
with the record: a different VIN raises a warning, a missing one can be taken over.

**Battery check.** Four phases, the app notices the start of the engine by itself:

| Phase | Measured | Good | Weak | Bad |
|---|---|---|---|---|
| Rest, ignition on | Median of 5 s | from 12.4 V | from 12.1 V | below |
| Start | Lowest value | from 9.6 V | from 9.0 V | below |
| Charging at idle | Median after 8 s | 13.5 to 14.8 V | from 12.5 V | otherwise |
| Charging with consumers | Median after 8 s | from 13.2 V | from 12.6 V | below |

During the check only voltage and engine speed are requested, so voltage arrives as often as
possible. The adapter can still miss the lowest point. If no drop was seen, the start is not
rated. The screen says that this is an indication and not a load test.

## Storage

- `measurements` gets the signals `cranking` and `alternatorLoaded`.
- Inspections get `diagnosis`: one JSON object with everything read at one moment, its time
  and source. Simulated ones are refused outside demo workshops, like measurements.

## Emulator

Three cars: healthy, misfire (`P0301` with freeze frame), weak battery. In the battery check
the engine and the consumers of the emulated car are switched by buttons.

## Testing

Byte-level tests for every answer format, integration tests of session and emulator, unit
tests for the phases of the battery check, the whole flow in the browser.
