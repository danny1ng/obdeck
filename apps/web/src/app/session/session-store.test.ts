import { TestBed } from '@angular/core/testing';
import { isStale } from '@obdeck/obd-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionStore } from './session-store';

describe('session store', () => {
  let store: SessionStore;

  beforeEach(() => {
    vi.useFakeTimers();
    store = TestBed.inject(SessionStore);
  });

  afterEach(async () => {
    await store.leave();
    vi.useRealTimers();
  });

  it('runs the demo from engine start and records history', async () => {
    store.startDemo();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(store.battery().resting?.value).toBe(12.5);

    await vi.advanceTimersByTimeAsync(6_000);
    const mode = store.mode();
    const session = store.session();
    const history = store.history();
    const battery = store.battery();
    expect(battery.resting?.value).toBe(12.5);
    expect(session.readings.voltage?.value).toBeCloseTo(14.2, 0);
    expect(mode).toBe('demo');
    expect(session.status).toBe('live');
    expect(session.readings.rpm?.value).toBeGreaterThan(700);
    expect(history.length).toBeGreaterThan(5);
  });

  it('keeps 60 seconds of history', async () => {
    store.startDemo();
    await vi.advanceTimersByTimeAsync(90_000);
    const history = store.history();
    expect(history.at(-1)!.at - history[0]!.at).toBeLessThanOrEqual(60_000);
    expect(history.length).toBeGreaterThan(500);
  });

  it('keeps values and history after the adapter is unplugged, then reconnects', async () => {
    store.startDemo();
    await vi.advanceTimersByTimeAsync(3_000);
    store.unplug();
    await vi.advanceTimersByTimeAsync(1_000);
    const session = store.session();
    const history = store.history();
    expect(session.status).toBe('disconnected');
    expect(session.readings.rpm).toBeDefined();
    expect(history.length).toBeGreaterThan(5);

    void store.reconnect();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(store.session().status).toBe('live');
  });

  it('is not confused by a jump of the system clock', async () => {
    store.startDemo();
    await vi.advanceTimersByTimeAsync(3_000);
    vi.setSystemTime(Date.now() + 3_600_000);
    await vi.advanceTimersByTimeAsync(1_000);

    const session = store.session();
    const history = store.history();
    const now = store.now();
    expect(isStale('rpm', session.readings.rpm!, now)).toBe(false);
    expect(history.at(-1)!.at - history[0]!.at).toBeLessThan(5_000);
  });

  it('follows the demo ignition', async () => {
    store.startDemo();
    await vi.advanceTimersByTimeAsync(3_000);
    store.setIgnition(false);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(store.session().status).toBe('no-vehicle');
    expect(store.session().readings.voltage?.value).toBe(12.4);

    store.setIgnition(true);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(store.session().status).toBe('live');
  });

  it('survives an immediate restart', async () => {
    store.startDemo();
    void store.leave();
    store.startDemo();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(store.session().status).toBe('live');
  });
});
