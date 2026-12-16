# OBDeck Phase 2.4: Import from Text and Offline Work

Status: approved
Date: 2026-12-16

## Purpose

Bring data of another diagnostic tool into an inspection with a review step, and keep
working when the garage has no network. Import goes first, offline comes second.

## Import from text

A button on the overview and the vehicle page opens `/workshop/import`. The user pastes the
text of another tool's report, presses "Parse", checks what was found, picks the vehicle and
saves a new inspection.

The parser is generic, based on keys, numbers and units. It does not know any vendor's
layout or protocol.

| Found | Rule |
|---|---|
| VIN | 17 characters, valid per ISO 3779, standalone or after VIN / FIN |
| Trouble codes | `P/C/B/U` plus four hex characters; words after it are kept as the tool's description |
| List of codes | pending or permanent only if the line or a heading right above says so; else stored |
| Measurements | a label with a number and a unit: V, °C, rpm, km/h, %, g/s, kPa; comma decimals |
| Date | `dd.mm.yyyy` or `yyyy-mm-dd`, used as the inspection date |
| Anything else | shown as "not recognized", never saved |

Signals are recognized by keywords in German, English and Russian (battery, alternator,
coolant, engine speed, speed, load, air flow, intake pressure). A label that does not match
a known signal stays unrecognized. Found codes get the same plain descriptions as the
diagnosis screen where known.

The preview has a checkbox per found item. Saving creates a draft inspection with
`source: 'imported'` on every imported value, plus the chosen VIN and code lists. Imported
values are labelled as such wherever they appear. The pasted text never leaves the browser.

## Offline work

- A service worker keeps the application shell; the app opens without a network.
- Every screen reads through a cache: successful GET answers are kept in the browser and
  served when the network is gone. This covers lists, vehicles, customers and inspections.
- The account of the last sign-in is remembered, so an offline browser stays signed in. When
  the API answers 401 again, the normal sign-in applies.
- Drafts are stored in IndexedDB on every change. Closing the tab or losing the network
  keeps them. A draft with unsaved changes is sent again when the browser is online: on the
  `online` event and every few seconds.
- `Drafts.start` (new inspection) works offline: the browser already picks the inspection
  id, so a local draft with base revision 0 waits in the queue and is created on sync.
- New customers and vehicles still need the server, their ids come from the database.
- Conflicts are resolved by the existing revisions: a repeated PUT is harmless, an outdated
  one gets `409` with the stored version.
- Local data is keyed by workshop and dropped on explicit sign-out or when another workshop
  signs in.

Service workers need HTTPS or `localhost`; the cluster serves `obdeck.localhost`, a public
server will have HTTPS.

## Testing

- Unit tests of the parser with German, English and Russian text fragments and garbage.
- Unit tests of the local draft store with a fake IndexedDB.
- Browser tests: import from pasted text including review; an inspection edited while the
  network is cut, reloaded and synced afterwards.
