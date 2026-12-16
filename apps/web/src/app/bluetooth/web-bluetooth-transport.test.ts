import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AdapterInUseError,
  UnsupportedAdapterError,
  WebBluetoothTransport,
} from './web-bluetooth-transport';

const uuid = (short: string) => `0000${short}-0000-1000-8000-00805f9b34fb`;

class FakeCharacteristic extends EventTarget {
  readonly uuid: string;
  readonly properties: Record<string, boolean>;
  value: DataView | undefined;
  readonly writeValueWithoutResponse = vi.fn<() => Promise<void>>(() =>
    Promise.resolve(),
  );
  readonly writeValueWithResponse = vi.fn<() => Promise<void>>(() => Promise.resolve());
  readonly startNotifications = vi.fn<() => Promise<this>>(() => Promise.resolve(this));

  constructor(short: string, properties: Record<string, boolean>) {
    super();
    this.uuid = uuid(short);
    this.properties = properties;
  }

  notify(text: string) {
    this.value = new DataView(new TextEncoder().encode(text).buffer);
    this.dispatchEvent(new Event('characteristicvaluechanged'));
  }
}

class FakeDevice extends EventTarget {
  readonly name = 'IOS-Vlink';
  readonly gatt;

  constructor(serviceUuid: string, characteristics: readonly FakeCharacteristic[]) {
    super();
    const service = {
      uuid: serviceUuid,
      getCharacteristics: () => Promise.resolve(characteristics),
      getCharacteristic: (id: string) =>
        Promise.resolve(characteristics.find((item) => item.uuid === id)),
    };
    const gatt = {
      connected: false,
      connect: () => {
        gatt.connected = true;
        return Promise.resolve(gatt);
      },
      disconnect: () => {
        gatt.connected = false;
        this.dispatchEvent(new Event('gattserverdisconnected'));
      },
      getPrimaryServices: () => Promise.resolve([service]),
      getPrimaryService: () => Promise.resolve(service),
    };
    this.gatt = gatt;
  }
}

/** Minimal `navigator.locks` with the `ifAvailable` behaviour. */
function fakeLocks() {
  let held = false;
  return {
    request: async (
      _name: string,
      _options: unknown,
      callback: (lock: object | null) => unknown,
    ) => {
      if (held) return callback(null);
      held = true;
      try {
        return await callback({});
      } finally {
        held = false;
      }
    },
  };
}

describe('WebBluetoothTransport', () => {
  let notifier: FakeCharacteristic;
  let writer: FakeCharacteristic;
  let device: FakeDevice;

  beforeEach(() => {
    notifier = new FakeCharacteristic('2af0', { notify: true });
    writer = new FakeCharacteristic('2af1', { writeWithoutResponse: true });
    device = new FakeDevice(uuid('18f0'), [notifier, writer]);
    vi.stubGlobal('navigator', {
      bluetooth: { requestDevice: () => Promise.resolve(device) },
      locks: fakeLocks(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('writes to the write channel and receives notifications', async () => {
    const transport = new WebBluetoothTransport();
    const received: string[] = [];
    transport.onData((chunk) => received.push(new TextDecoder().decode(chunk)));
    await transport.connect();
    expect(transport.profile?.name).toBe('18F0');

    await transport.write(new TextEncoder().encode('ATI\r'));
    expect(writer.writeValueWithoutResponse).toHaveBeenCalledOnce();
    notifier.notify('ELM327 v2.2\r\r>');
    expect(received).toEqual(['ELM327 v2.2\r\r>']);
  });

  it('never writes to an unsupported adapter but lists its services', async () => {
    const unknown = new FakeCharacteristic('abce', { notify: true, write: true });
    device = new FakeDevice(uuid('abcd'), [unknown]);
    const transport = new WebBluetoothTransport();
    await expect(transport.connect()).rejects.toThrow(UnsupportedAdapterError);
    expect(transport.services).toHaveLength(1);
    await expect(transport.write(new Uint8Array([1]))).rejects.toThrow(
      'Adapter is not connected',
    );
    expect(unknown.writeValueWithResponse).not.toHaveBeenCalled();
    expect(device.gatt.connected).toBe(false);
  });

  it('reports an unexpected disconnect', async () => {
    const transport = new WebBluetoothTransport();
    const onDisconnect = vi.fn<() => void>();
    transport.onDisconnect(onDisconnect);
    await transport.connect();
    device.gatt.disconnect();
    expect(onDisconnect).toHaveBeenCalledOnce();
  });

  it('allows one connection at a time and frees the lock afterwards', async () => {
    const first = new WebBluetoothTransport();
    const second = new WebBluetoothTransport();
    await first.connect();
    await expect(second.connect()).rejects.toThrow(AdapterInUseError);
    await first.disconnect();
    await vi.waitFor(() => second.connect());
    expect(second.profile?.name).toBe('18F0');
  });
});
