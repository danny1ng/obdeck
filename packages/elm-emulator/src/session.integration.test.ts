import { isStale, ObdSession } from '@obdeck/obd-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmulatorTransport, type Scenario } from './emulator-transport';

async function start(scenario: Scenario) {
  const session = new ObdSession(new EmulatorTransport({ scenario, latencyMs: 5 }));
  const connected = session.connect();
  await vi.advanceTimersByTimeAsync(500);
  await connected;
  return session;
}

describe('ObdSession with the emulator', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each<Scenario>(['drive', 'fragmented'])(
    'reads all signals: %s',
    async (scenario) => {
      const session = await start(scenario);
      await vi.advanceTimersByTimeAsync(1_000);

      expect(session.state).toMatchObject({ status: 'live', adapter: 'ELM327 v1.5' });
      expect(session.state.supported).toHaveLength(9);
      const { rpm, coolant, voltage } = session.state.readings;
      expect(rpm?.value).toBeGreaterThan(700);
      expect(coolant?.value).toBeCloseTo(89, -1);
      expect(voltage?.value).toBeCloseTo(14.2, 0);
      await session.disconnect();
    },
  );

  it('stops polling a PID that has no data', async () => {
    const session = new ObdSession(
      new EmulatorTransport({ scenario: 'unsupported-pid', latencyMs: 5 }),
    );
    const seen = new Set<string>();
    session.subscribe(({ supported }) => supported.forEach((id) => seen.add(id)));
    const connected = session.connect();
    await vi.advanceTimersByTimeAsync(2_000);
    await connected;

    expect(seen).toContain('maf');
    expect(session.state.supported).not.toContain('maf');
    expect(session.state).toMatchObject({ status: 'live' });
    await session.disconnect();
  });

  it('shows the voltage when the ignition is off and allows a retry', async () => {
    const session = await start('ignition-off');
    expect(session.state).toMatchObject({
      status: 'no-vehicle',
      readings: { voltage: { value: 12.4 } },
    });
    const retried = session.retry();
    expect(session.state.status).toBe('connecting');
    await vi.advanceTimersByTimeAsync(100);
    await retried;
    expect(session.state.status).toBe('no-vehicle');
    await session.disconnect();
  });

  it('follows the ignition and keeps the voltage up to date', async () => {
    const emulator = new EmulatorTransport({ latencyMs: 5 });
    const session = new ObdSession(emulator);
    const connected = session.connect();
    await vi.advanceTimersByTimeAsync(500);
    await connected;

    emulator.setIgnition(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(session.state.status).toBe('no-vehicle');
    expect(session.state.readings.voltage?.value).toBe(12.4);

    await vi.advanceTimersByTimeAsync(30_000);
    const { voltage } = session.state.readings;
    expect(voltage && isStale('voltage', voltage, performance.now())).toBe(false);

    emulator.setIgnition(true);
    const retried = session.retry();
    await vi.advanceTimersByTimeAsync(500);
    await retried;
    expect(session.state.status).toBe('live');
    await session.disconnect();
  });

  it('survives a late response', async () => {
    const session = await start('late-response');
    await vi.advanceTimersByTimeAsync(4_000);
    expect(session.state.status).toBe('live');
    expect(session.state.readings.rpm).toBeDefined();
    await session.disconnect();
  });

  it('keeps the last readings but marks the session after a connection loss', async () => {
    const session = await start('connection-loss');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(session.state.status).toBe('disconnected');
    const { rpm } = session.state.readings;
    expect(rpm && isStale('rpm', rpm, performance.now())).toBe(true);
  });

  it('can reconnect', async () => {
    const session = await start('drive');
    await session.disconnect();
    const connected = session.connect();
    await vi.advanceTimersByTimeAsync(500);
    await connected;
    expect(session.state.status).toBe('live');
    await session.disconnect();
  });
});
