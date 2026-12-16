import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EmulatorTransport } from './emulator-transport';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const emulator = new EmulatorTransport({ latencyMs: 10 });
  let received = '';
  emulator.onData((chunk) => {
    received += new TextDecoder().decode(chunk);
  });
  await emulator.connect();
  return async (...commands: string[]) => {
    received = '';
    for (const command of commands) {
      await emulator.write(new TextEncoder().encode(`${command}\r`));
    }
    await vi.advanceTimersByTimeAsync(20);
    return received;
  };
}

it('echoes and uses spaces until told otherwise', async () => {
  const send = await setup();
  expect(await send('0100')).toBe('0100\rSEARCHING...\r41 00 9E 39 80 01\r\r>');
  await send('ATE0');
  await send('ATS0');
  expect(await send('0100')).toBe('41009E398001\r\r>');
});

it('answers ? to unknown commands', async () => {
  const send = await setup();
  expect(await send('04')).toBe('04\r?\r\r>');
});

it('aborts when a command arrives too early', async () => {
  const send = await setup();
  expect(await send('010C', '010D')).toBe('STOPPED\r\r>');
});
