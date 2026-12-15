import type { ElmResult } from '@obdeck/obd-core';
import { isWebBluetoothAvailable } from '../bluetooth/web-bluetooth-transport';
import { useExplorer, type ExplorerDevice } from './use-explorer';

const COMMANDS = [
  { command: 'ATI', label: 'Adapter version' },
  { command: 'AT@1', label: 'Adapter description' },
  { command: 'ATRV', label: 'Voltage' },
  { command: '0100', label: 'Supported PIDs' },
] as const;

const BUTTON =
  'rounded-md bg-zinc-700 px-4 py-2 font-medium hover:bg-zinc-600 focus-visible:outline-2 ' +
  'focus-visible:outline-offset-2 focus-visible:outline-amber-400 disabled:opacity-40';

const visible = (text: string) => text.replaceAll('\r', '␍').replaceAll('\n', '␊');

function formatResult(result: ElmResult): string {
  if (result.kind === 'text') return result.text;
  if (result.kind === 'error') return `Error: ${result.error}`;
  return result.payloads
    .map((bytes) => bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(' '))
    .join(' | ');
}

function saveJson(data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'obdeck-explorer.json';
  link.click();
  URL.revokeObjectURL(url);
}

function Device({ device }: { device: ExplorerDevice }) {
  return (
    <section aria-label="Device" className="space-y-2">
      <h2 className="text-xl font-semibold">{device.name}</h2>
      {device.profile && <p>Matched profile: {device.profile.name}</p>}
      <ul className="space-y-2 font-mono text-sm">
        {device.services.map((service) => (
          <li key={service.uuid}>
            {service.uuid}
            <ul className="pl-6 text-zinc-300">
              {service.characteristics.map(({ uuid, properties }) => (
                <li key={uuid}>
                  {uuid} [{properties.join(', ')}]
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Explorer() {
  const explorer = useExplorer();
  const { status, device, log, results, error } = explorer;
  const bluetooth = isWebBluetoothAvailable();
  const connected = status === 'connected';

  return (
    <main className="mx-auto min-h-screen max-w-5xl space-y-6 bg-zinc-900 p-8 text-zinc-100">
      <header>
        <h1 className="text-3xl font-bold">OBDeck BLE Explorer</h1>
        <p className="text-zinc-300">
          Read-only adapter check. Close other apps that use the adapter first.
        </p>
      </header>

      {!bluetooth && (
        <p className="rounded-md border border-amber-400 p-4">
          This browser does not support Web Bluetooth. Use Chrome or Edge on macOS,
          Windows or Android. The emulator works everywhere.
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={BUTTON}
          disabled={!bluetooth || status !== 'disconnected'}
          onClick={() => void explorer.connectAdapter()}
        >
          Connect adapter
        </button>
        <button
          type="button"
          className={BUTTON}
          disabled={status !== 'disconnected'}
          onClick={() => void explorer.connectEmulator()}
        >
          Use emulator
        </button>
        <button
          type="button"
          className={BUTTON}
          disabled={!connected}
          onClick={() => void explorer.disconnect()}
        >
          Disconnect
        </button>
        <output className="self-center">{status}</output>
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-red-400 p-4">
          {error}
        </p>
      )}

      {device && <Device device={device} />}

      <section aria-label="Commands" className="space-y-3">
        <div className="flex flex-wrap gap-3">
          {COMMANDS.map(({ command, label }) => (
            <button
              key={command}
              type="button"
              className={BUTTON}
              disabled={!connected}
              onClick={() => void explorer.run(command)}
            >
              {label} ({command})
            </button>
          ))}
        </div>
        <ul aria-label="Results" className="font-mono">
          {results.map(({ command, result }, index) => (
            <li key={index}>
              {command}: {formatResult(result)}
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Traffic" className="space-y-3">
        <button
          type="button"
          className={BUTTON}
          disabled={log.length === 0 && !device}
          onClick={() => saveJson({ device, log, results })}
        >
          Save log as JSON
        </button>
        <pre className="max-h-80 overflow-auto rounded-md bg-black p-4 text-sm">
          {log.map(({ direction, text }) => `${direction} ${visible(text)}`).join('\n')}
        </pre>
      </section>

      <footer className="text-sm text-zinc-300">
        Web Bluetooth only reveals services this app already knows. If the list is empty,
        look up the adapter with nRF Connect on a phone.
      </footer>
    </main>
  );
}
