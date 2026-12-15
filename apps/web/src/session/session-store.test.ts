import { isStale } from '@obdeck/obd-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSessionStore as store } from './session-store';

describe('session store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(async () => {
    await store.getState().leave();
    vi.useRealTimers();
  });

  it('runs the demo from engine start and records history', async () => {
    store.getState().startDemo();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(store.getState().battery.resting?.value).toBe(12.5);

    await vi.advanceTimersByTimeAsync(6_000);
    const { mode, session, history, battery } = store.getState();
    expect(battery.resting?.value).toBe(12.5);
    expect(session.readings.voltage?.value).toBeCloseTo(14.2, 0);
    expect(mode).toBe('demo');
    expect(session.status).toBe('live');
    expect(session.readings.rpm?.value).toBeGreaterThan(700);
    expect(history.length).toBeGreaterThan(5);
  });

  it('keeps 60 seconds of history', async () => {
    store.getState().startDemo();
    await vi.advanceTimersByTimeAsync(90_000);
    const { history } = store.getState();
    expect(history.at(-1)!.at - history[0]!.at).toBeLessThanOrEqual(60_000);
    expect(history.length).toBeGreaterThan(500);
  });

  it('keeps values and history after the adapter is unplugged, then reconnects', async () => {
    store.getState().startDemo();
    await vi.advanceTimersByTimeAsync(3_000);
    store.getState().demo.unplug();
    await vi.advanceTimersByTimeAsync(1_000);
    const { session, history } = store.getState();
    expect(session.status).toBe('disconnected');
    expect(session.readings.rpm).toBeDefined();
    expect(history.length).toBeGreaterThan(5);

    void store.getState().reconnect();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(store.getState().session.status).toBe('live');
  });

  it('is not confused by a jump of the system clock', async () => {
    store.getState().startDemo();
    await vi.advanceTimersByTimeAsync(3_000);
    vi.setSystemTime(Date.now() + 3_600_000);
    await vi.advanceTimersByTimeAsync(1_000);

    const { session, history, now } = store.getState();
    expect(isStale('rpm', session.readings.rpm!, now)).toBe(false);
    expect(history.at(-1)!.at - history[0]!.at).toBeLessThan(5_000);
  });

  it('follows the demo ignition', async () => {
    store.getState().startDemo();
    await vi.advanceTimersByTimeAsync(3_000);
    store.getState().demo.setIgnition(false);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(store.getState().session.status).toBe('no-vehicle');
    expect(store.getState().session.readings.voltage?.value).toBe(12.4);

    store.getState().demo.setIgnition(true);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(store.getState().session.status).toBe('live');
  });

  it('survives an immediate restart, as in React strict mode', async () => {
    store.getState().startDemo();
    void store.getState().leave();
    store.getState().startDemo();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(store.getState().session.status).toBe('live');
  });
});
