import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EmulatorTransport } from '@obdeck/elm-emulator';
import {
  ElmClient,
  toCommand,
  type ElmResult,
  type TrafficEntry,
  type Transport,
} from '@obdeck/obd-core';
import type { AdapterProfile, ServiceInfo } from '../bluetooth/profiles';
import {
  isWebBluetoothAvailable,
  WebBluetoothTransport,
} from '../bluetooth/web-bluetooth-transport';
import { injectTranslate } from '../i18n/i18n';
import { Button } from '../ui/button';

interface ExplorerDevice {
  readonly name: string;
  readonly profile: AdapterProfile | undefined;
  readonly services: readonly ServiceInfo[];
}

interface CommandResult {
  readonly command: string;
  readonly result: ElmResult;
}

const COMMANDS = [
  { command: 'ATI', label: 'explorer.version' },
  { command: 'AT@1', label: 'explorer.description' },
  { command: 'ATRV', label: 'explorer.voltage' },
  { command: '0100', label: 'explorer.supportedPids' },
] as const;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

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

/** Shows what an adapter offers and how it answers harmless commands. */
@Component({
  selector: 'app-explorer',
  imports: [Button, RouterLink],
  host: { role: 'main', class: 'mx-auto block min-h-screen max-w-5xl space-y-6 p-8' },
  templateUrl: './explorer.html',
})
export class Explorer {
  protected readonly t = injectTranslate();
  protected readonly bluetooth = isWebBluetoothAvailable();
  protected readonly commands = COMMANDS;
  protected readonly format = formatResult;

  protected readonly status = signal<'disconnected' | 'connecting' | 'connected'>(
    'disconnected',
  );
  protected readonly device = signal<ExplorerDevice | undefined>(undefined);
  protected readonly log = signal<readonly TrafficEntry[]>([]);
  protected readonly results = signal<readonly CommandResult[]>([]);
  protected readonly error = signal<string | undefined>(undefined);

  protected readonly connected = computed(() => this.status() === 'connected');
  protected readonly statusText = computed(() =>
    this.t(`explorer.state.${this.status()}`),
  );
  protected readonly traffic = computed(() =>
    this.log()
      .map(({ direction, text }) => `${direction} ${visible(text)}`)
      .join('\n'),
  );

  #connection: { readonly transport: Transport; readonly client: ElmClient } | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => void this.disconnect());
  }

  protected async connectAdapter(): Promise<void> {
    const transport = new WebBluetoothTransport();
    await this.#open(transport, () => ({
      name: transport.deviceName ?? this.t('explorer.unnamed'),
      profile: transport.profile,
      services: transport.services,
    }));
  }

  protected async connectEmulator(): Promise<void> {
    await this.#open(new EmulatorTransport(), () => ({
      name: this.t('explorer.emulator'),
      profile: undefined,
      services: [],
    }));
  }

  protected async disconnect(): Promise<void> {
    const connection = this.#connection;
    this.#connection = undefined;
    this.status.set('disconnected');
    connection?.client.dispose();
    await connection?.transport.disconnect();
  }

  protected async run(command: string): Promise<void> {
    const client = this.#connection?.client;
    if (!client) return;
    try {
      const result = await client.send(toCommand(command));
      this.results.update((items) => [...items, { command, result }]);
    } catch (cause) {
      this.error.set(messageOf(cause));
    }
  }

  protected save(): void {
    saveJson({ device: this.device(), log: this.log(), results: this.results() });
  }

  async #open(transport: Transport, describe: () => ExplorerDevice): Promise<void> {
    this.error.set(undefined);
    this.device.set(undefined);
    this.log.set([]);
    this.results.set([]);
    this.status.set('connecting');
    try {
      await transport.connect();
      const client = new ElmClient(transport);
      client.onTraffic((entry) => this.log.update((entries) => [...entries, entry]));
      transport.onDisconnect(() => {
        if (this.#connection?.transport === transport) void this.disconnect();
      });
      this.#connection = { transport, client };
      this.status.set('connected');
    } catch (cause) {
      this.status.set('disconnected');
      this.error.set(messageOf(cause));
    }
    this.device.set(describe());
  }
}
