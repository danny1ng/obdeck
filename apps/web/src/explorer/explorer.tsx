import type { ElmResult } from '@obdeck/obd-core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { isWebBluetoothAvailable } from '../bluetooth/web-bluetooth-transport';
import { Button } from '../ui/button';
import { useExplorer, type ExplorerDevice } from './use-explorer';

const COMMANDS = [
  { command: 'ATI', label: 'version' },
  { command: 'AT@1', label: 'description' },
  { command: 'ATRV', label: 'voltage' },
  { command: '0100', label: 'supportedPids' },
] as const;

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
  const { t } = useTranslation();
  return (
    <section aria-label={t('explorer.device')} className="space-y-2">
      <h2 className="text-xl font-semibold">{device.name}</h2>
      {device.profile && <p>{t('explorer.profile', { name: device.profile.name })}</p>}
      <ul className="space-y-2 font-mono text-sm">
        {device.services.map((service) => (
          <li key={service.uuid}>
            {service.uuid}
            <ul className="pl-6 text-dim">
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
  const { t } = useTranslation();
  const explorer = useExplorer();
  const { status, device, log, results, error } = explorer;
  const bluetooth = isWebBluetoothAvailable();
  const connected = status === 'connected';

  return (
    <main className="mx-auto min-h-screen max-w-5xl space-y-6 p-8">
      <header>
        <h1 className="text-3xl font-bold">{t('explorer.title')}</h1>
        <p className="text-dim">{t('explorer.intro')}</p>
      </header>

      {!bluetooth && (
        <p className="rounded-md border border-warn p-4">{t('start.unsupported')}</p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button
          disabled={!bluetooth || status !== 'disconnected'}
          onClick={() => void explorer.connectAdapter()}
        >
          {t('start.connect')}
        </Button>
        <Button
          disabled={status !== 'disconnected'}
          onClick={() => void explorer.connectEmulator()}
        >
          {t('explorer.useEmulator')}
        </Button>
        <Button disabled={!connected} onClick={() => void explorer.disconnect()}>
          {t('explorer.disconnect')}
        </Button>
        <output className="self-center">{t(`explorer.state.${status}`)}</output>
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-bad p-4">
          {error}
        </p>
      )}

      {device && <Device device={device} />}

      <section aria-label={t('explorer.commands')} className="space-y-3">
        <div className="flex flex-wrap gap-3">
          {COMMANDS.map(({ command, label }) => (
            <Button
              key={command}
              disabled={!connected}
              onClick={() => void explorer.run(command)}
            >
              {t(`explorer.${label}`)} ({command})
            </Button>
          ))}
        </div>
        <ul aria-label={t('explorer.results')} className="font-mono">
          {results.map(({ command, result }, index) => (
            <li key={index}>
              {command}: {formatResult(result)}
            </li>
          ))}
        </ul>
      </section>

      <section aria-label={t('explorer.traffic')} className="space-y-3">
        <Button
          disabled={log.length === 0 && !device}
          onClick={() => saveJson({ device, log, results })}
        >
          {t('explorer.save')}
        </Button>
        <pre className="max-h-80 overflow-auto rounded-md bg-black p-4 text-sm">
          {log.map(({ direction, text }) => `${direction} ${visible(text)}`).join('\n')}
        </pre>
      </section>

      <footer className="space-y-3 text-dim">
        <p>{t('explorer.hint')}</p>
        <Link to="/" className="underline underline-offset-4 hover:text-ink">
          {t('explorer.back')}
        </Link>
      </footer>
    </main>
  );
}
