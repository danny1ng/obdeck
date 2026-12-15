import { describe, expect, it } from 'vitest';
import { decodeSignal, decodeSupportedPids, SIGNALS, type SignalId } from './signals';

const decode = (id: SignalId, payload: number[]) =>
  decodeSignal(
    SIGNALS.find((signal) => signal.id === id)!,
    payload,
  );

describe('decodeSignal', () => {
  it.each<[SignalId, number[], number]>([
    ['rpm', [0x1a, 0xf8], 1726],
    ['rpm', [0xff, 0xff], 16383.75],
    ['speed', [0xff], 255],
    ['load', [0x00], 0],
    ['load', [0xff], 100],
    ['throttle', [0xff], 100],
    ['map', [0x65], 101],
    ['maf', [0x01, 0x90], 4],
    ['stft1', [0x00], -100],
    ['stft1', [0x80], 0],
    ['ltft1', [0xff], 99.21875],
    ['coolant', [0x00], -40],
    ['coolant', [0x81], 89],
  ])('%s %j is %d', (id, payload, expected) => {
    expect(decode(id, payload)).toBeCloseTo(expected, 5);
  });

  it('returns undefined when bytes are missing', () => {
    expect(decode('rpm', [0x1a])).toBeUndefined();
    expect(decode('speed', [])).toBeUndefined();
  });
});

describe('decodeSupportedPids', () => {
  it('reads the first and the last bit', () => {
    expect([...decodeSupportedPids(0x00, [[0x80, 0, 0, 0x01]])]).toEqual([0x01, 0x20]);
  });

  it('applies the base', () => {
    expect([...decodeSupportedPids(0x20, [[0x80, 0, 0, 0]])]).toEqual([0x21]);
  });

  it('combines the masks of several ECUs', () => {
    const pids = decodeSupportedPids(0, [
      [0x80, 0, 0, 0],
      [0x40, 0, 0, 0],
    ]);
    expect([...pids]).toEqual([1, 2]);
  });
});
