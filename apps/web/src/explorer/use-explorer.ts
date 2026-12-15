import { EmulatorTransport } from '@obdeck/elm-emulator';
import {
  ElmClient,
  toCommand,
  type ElmResult,
  type TrafficEntry,
  type Transport,
} from '@obdeck/obd-core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AdapterProfile, ServiceInfo } from '../bluetooth/profiles';
import { WebBluetoothTransport } from '../bluetooth/web-bluetooth-transport';

export type ExplorerStatus = 'disconnected' | 'connecting' | 'connected';

export interface ExplorerDevice {
  readonly name: string;
  readonly profile: AdapterProfile | undefined;
  readonly services: readonly ServiceInfo[];
}

export interface CommandResult {
  readonly command: string;
  readonly result: ElmResult;
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function useExplorer() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<ExplorerStatus>('disconnected');
  const [device, setDevice] = useState<ExplorerDevice>();
  const [log, setLog] = useState<readonly TrafficEntry[]>([]);
  const [results, setResults] = useState<readonly CommandResult[]>([]);
  const [error, setError] = useState<string>();
  const connection = useRef<{ transport: Transport; client: ElmClient }>(undefined);

  const disconnect = useCallback(async () => {
    const current = connection.current;
    connection.current = undefined;
    setStatus('disconnected');
    current?.client.dispose();
    await current?.transport.disconnect();
  }, []);

  useEffect(() => () => void disconnect(), [disconnect]);

  const open = async (transport: Transport, describe: () => ExplorerDevice) => {
    setError(undefined);
    setDevice(undefined);
    setLog([]);
    setResults([]);
    setStatus('connecting');
    try {
      await transport.connect();
      const client = new ElmClient(transport);
      client.onTraffic((entry) => setLog((entries) => [...entries, entry]));
      transport.onDisconnect(() => {
        if (connection.current?.transport === transport) void disconnect();
      });
      connection.current = { transport, client };
      setStatus('connected');
    } catch (cause) {
      setStatus('disconnected');
      setError(messageOf(cause));
    }
    setDevice(describe());
  };

  const connectAdapter = () => {
    const transport = new WebBluetoothTransport();
    return open(transport, () => ({
      name: transport.deviceName ?? t('explorer.unnamed'),
      profile: transport.profile,
      services: transport.services,
    }));
  };

  const connectEmulator = () =>
    open(new EmulatorTransport(), () => ({
      name: t('explorer.emulator'),
      profile: undefined,
      services: [],
    }));

  const run = async (command: string) => {
    const client = connection.current?.client;
    if (!client) return;
    try {
      const result = await client.send(toCommand(command));
      setResults((items) => [...items, { command, result }]);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };

  return {
    status,
    device,
    log,
    results,
    error,
    connectAdapter,
    connectEmulator,
    disconnect,
    run,
  };
}
