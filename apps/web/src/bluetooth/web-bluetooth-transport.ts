import type { Transport, Unsubscribe } from '@obdeck/obd-core';
import {
  matchProfile,
  PROFILES,
  type AdapterProfile,
  type ServiceInfo,
} from './profiles';

const PROPERTY_NAMES = [
  'read',
  'write',
  'writeWithoutResponse',
  'notify',
  'indicate',
] as const;

export class UnsupportedAdapterError extends Error {
  override readonly name = 'UnsupportedAdapterError';
}

export class AdapterInUseError extends Error {
  override readonly name = 'AdapterInUseError';
}

export function isWebBluetoothAvailable(): boolean {
  return 'bluetooth' in navigator;
}

/** Holds a lock so that only one tab talks to an adapter. Resolves with its release. */
function acquireAdapterLock(): Promise<() => void> {
  return new Promise((resolve, reject) => {
    navigator.locks
      .request('obdeck-adapter', { ifAvailable: true }, (lock) => {
        if (!lock) throw new AdapterInUseError('Another OBDeck tab is using the adapter');
        return new Promise<void>((release) => resolve(release));
      })
      .catch(reject);
  });
}

async function readServices(server: BluetoothRemoteGATTServer): Promise<ServiceInfo[]> {
  const services = await server.getPrimaryServices().catch((error: unknown) => {
    if (error instanceof DOMException && error.name === 'NotFoundError') return [];
    throw error;
  });
  return Promise.all(
    services.map(async (service) => ({
      uuid: service.uuid,
      characteristics: (await service.getCharacteristics()).map(
        ({ uuid, properties }) => ({
          uuid,
          properties: PROPERTY_NAMES.filter((name) => properties[name]),
        }),
      ),
    })),
  );
}

export class WebBluetoothTransport implements Transport {
  readonly #dataListeners = new Set<(chunk: Uint8Array) => void>();
  readonly #disconnectListeners = new Set<() => void>();
  #device: BluetoothDevice | undefined;
  #writer: BluetoothRemoteGATTCharacteristic | undefined;
  #notifier: BluetoothRemoteGATTCharacteristic | undefined;
  #releaseLock: (() => void) | undefined;

  /** Filled during `connect()`, also when the adapter turns out to be unsupported. */
  services: readonly ServiceInfo[] = [];
  profile: AdapterProfile | undefined;

  get deviceName(): string | undefined {
    return this.#device?.name;
  }

  /** Must be called from a user gesture. */
  async connect(): Promise<void> {
    this.services = [];
    this.profile = undefined;
    this.#releaseLock = await acquireAdapterLock();
    try {
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: PROFILES.map(({ service }) => service),
      });
      this.#device = device;
      device.addEventListener('gattserverdisconnected', this.#handleDisconnect);
      if (!device.gatt) throw new UnsupportedAdapterError('Device has no GATT server');

      const server = await device.gatt.connect();
      this.services = await readServices(server);
      this.profile = matchProfile(this.services);
      if (!this.profile)
        throw new UnsupportedAdapterError('No known ELM327 channel found');

      const service = await server.getPrimaryService(this.profile.service);
      this.#writer = await service.getCharacteristic(this.profile.write);
      this.#notifier = await service.getCharacteristic(this.profile.notify);
      this.#notifier.addEventListener('characteristicvaluechanged', this.#handleValue);
      await this.#notifier.startNotifications();
    } catch (error) {
      await this.disconnect();
      throw error;
    }
  }

  disconnect(): Promise<void> {
    if (this.#device?.gatt?.connected) this.#device.gatt.disconnect();
    this.#cleanUp();
    return Promise.resolve();
  }

  async write(data: Uint8Array): Promise<void> {
    if (!this.#writer) throw new Error('Adapter is not connected');
    const bytes = new Uint8Array(data);
    if (this.#writer.properties.writeWithoutResponse) {
      await this.#writer.writeValueWithoutResponse(bytes);
    } else {
      await this.#writer.writeValueWithResponse(bytes);
    }
  }

  onData(listener: (chunk: Uint8Array) => void): Unsubscribe {
    this.#dataListeners.add(listener);
    return () => this.#dataListeners.delete(listener);
  }

  onDisconnect(listener: () => void): Unsubscribe {
    this.#disconnectListeners.add(listener);
    return () => this.#disconnectListeners.delete(listener);
  }

  readonly #handleValue = (event: Event): void => {
    const { value } = event.target as BluetoothRemoteGATTCharacteristic;
    if (!value) return;
    const chunk = new Uint8Array(
      value.buffer,
      value.byteOffset,
      value.byteLength,
    ).slice();
    this.#dataListeners.forEach((listener) => listener(chunk));
  };

  readonly #handleDisconnect = (): void => {
    this.#cleanUp();
    this.#disconnectListeners.forEach((listener) => listener());
  };

  #cleanUp(): void {
    this.#device?.removeEventListener('gattserverdisconnected', this.#handleDisconnect);
    this.#notifier?.removeEventListener('characteristicvaluechanged', this.#handleValue);
    this.#writer = undefined;
    this.#notifier = undefined;
    this.#releaseLock?.();
    this.#releaseLock = undefined;
  }
}
