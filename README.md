# OBDeck

Browser-based OBD2 dashboard via Web Bluetooth.

> Work in progress. The BLE Explorer works today; the live dashboard is next.
> Tested with the built-in emulator; verification with a real adapter is pending.
>
> **[Open the demo](https://danny1ng.github.io/obdeck/)** and choose "Use emulator".

## What works

- Connects to ELM327 adapters over Bluetooth LE, directly from the browser
- Lists the adapter's known services and shows raw protocol traffic
- Includes an emulated adapter and car, so no hardware is needed to try it

## Safety

OBDeck is read-only by design. The protocol layer sends only commands from a fixed
allowlist. It cannot clear trouble codes, control components or write to an ECU.

## Structure

| Path                    | Purpose                                                           |
| ----------------------- | ----------------------------------------------------------------- |
| `apps/web`              | React app and Web Bluetooth transport                             |
| `packages/obd-core`     | Command queue, parsers and session, independent of the browser UI |
| `packages/elm-emulator` | ELM327 adapter and car emulated at byte level                     |

## Development

Requires Node.js 24.15 or newer and pnpm.

```bash
pnpm install
pnpm dev
pnpm test
```

## Limitations

- Web Bluetooth works in Chrome and Edge on macOS, Windows and Android. Safari,
  Firefox and all iOS browsers are not supported.
- Only standard OBD2 engine data is available, not manufacturer-specific modules.
- The adapter accepts one connection at a time. Close other apps first.

## Disclaimer

This project is not affiliated with any adapter or diagnostic app manufacturer. It
uses the standard OBD2 and ELM327 command sets.
