import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandNotAllowedError, toCommand, type ElmCommand } from './commands';
import { ConnectionLostError, ElmClient } from './elm-client';
import type { Transport } from './transport';

class FakeTransport implements Transport {
  readonly written: string[] = [];
  #onData: (chunk: Uint8Array) => void = () => {};
  #onDisconnect: () => void = () => {};

  connect = () => Promise.resolve();
  disconnect = () => Promise.resolve();

  write(data: Uint8Array): Promise<void> {
    this.written.push(new TextDecoder().decode(data));
    return Promise.resolve();
  }

  onData(listener: (chunk: Uint8Array) => void) {
    this.#onData = listener;
    return () => {};
  }

  onDisconnect(listener: () => void) {
    this.#onDisconnect = listener;
    return () => {};
  }

  receive(text: string) {
    this.#onData(new TextEncoder().encode(text));
  }

  drop() {
    this.#onDisconnect();
  }
}

const RPM = toCommand('010C');
const SPEED = toCommand('010D');

describe('ElmClient', () => {
  let transport: FakeTransport;
  let client: ElmClient;

  beforeEach(() => {
    vi.useFakeTimers();
    transport = new FakeTransport();
    client = new ElmClient(transport);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits for the prompt before sending the next command', async () => {
    const first = client.send(RPM);
    const second = client.send(SPEED);
    expect(transport.written).toEqual(['010C\r']);

    transport.receive('410C1AF8\r\r');
    expect(transport.written).toHaveLength(1);

    transport.receive('>');
    expect(await first).toEqual({ kind: 'data', payloads: [[0x1a, 0xf8]] });
    expect(transport.written).toEqual(['010C\r', '010D\r']);

    transport.receive('410D32\r\r>');
    expect(await second).toEqual({ kind: 'data', payloads: [[0x32]] });
  });

  it('joins fragmented packets', async () => {
    const result = client.send(RPM);
    for (const chunk of ['41', '0C1', 'AF8\r', '\r>']) transport.receive(chunk);
    expect(await result).toEqual({ kind: 'data', payloads: [[0x1a, 0xf8]] });
  });

  it('never sends a command that bypassed the type check', async () => {
    await expect(client.send('04' as ElmCommand)).rejects.toThrow(CommandNotAllowedError);
    expect(transport.written).toEqual([]);
  });

  it('discards a late answer and retries once', async () => {
    const result = client.send(RPM);
    await vi.advanceTimersByTimeAsync(2_100);
    transport.receive('410C0000\r\r>');
    expect(transport.written).toEqual(['010C\r', '010C\r']);

    transport.receive('410C1AF8\r\r>');
    expect(await result).toEqual({ kind: 'data', payloads: [[0x1a, 0xf8]] });
  });

  it('reports a timeout when the retry is late too, then continues', async () => {
    const result = client.send(RPM);
    await vi.advanceTimersByTimeAsync(2_100);
    transport.receive('>');
    await vi.advanceTimersByTimeAsync(2_100);
    transport.receive('>');
    expect(await result).toEqual({ kind: 'error', error: 'TIMEOUT' });

    const next = client.send(SPEED);
    transport.receive('410D00\r\r>');
    expect(await next).toEqual({ kind: 'data', payloads: [[0]] });
  });

  it('gives the protocol search 15 seconds', async () => {
    const result = client.send(toCommand('0100'));
    await vi.advanceTimersByTimeAsync(14_000);
    transport.receive('SEARCHING...\r4100BE1FA813\r\r>');
    expect(await result).toMatchObject({ kind: 'data' });
    expect(transport.written).toHaveLength(1);
  });

  it('fails when the adapter stays silent', async () => {
    const results = Promise.allSettled([client.send(RPM), client.send(SPEED)]);
    await vi.advanceTimersByTimeAsync(4_000);
    for (const result of await results) {
      expect(result).toMatchObject({ reason: expect.any(ConnectionLostError) });
    }
    await expect(client.send(RPM)).rejects.toThrow('Adapter stopped responding');
  });

  it('rejects current and queued commands on disconnect', async () => {
    const results = Promise.allSettled([client.send(RPM), client.send(SPEED)]);
    transport.drop();
    expect((await results).map(({ status }) => status)).toEqual(['rejected', 'rejected']);
  });

  it('reports traffic in both directions', async () => {
    const traffic: string[] = [];
    client.onTraffic(({ direction, text }) => traffic.push(`${direction} ${text}`));
    const result = client.send(SPEED);
    transport.receive('410D00\r\r>');
    await result;
    expect(traffic).toEqual(['tx 010D', 'rx 410D00\r\r>']);
  });
});
