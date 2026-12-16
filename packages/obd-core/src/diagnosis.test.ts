import { describe, expect, it } from 'vitest';
import type { ElmCommand } from './commands';
import {
  decodeStatus,
  decodeTroubleCode,
  decodeTroubleCodes,
  decodeVin,
  readDiagnosis,
} from './diagnosis';
import { parseResponse } from './response';

const ascii = (text: string) => Array.from(new TextEncoder().encode(text));

describe('decodeTroubleCode', () => {
  it.each([
    [0x03, 0x01, 'P0301'],
    [0x14, 0x9c, 'P149C'],
    [0x41, 0x23, 'C0123'],
    [0x92, 0x34, 'B1234'],
    [0xc1, 0x00, 'U0100'],
    [0x24, 0x63, 'P2463'],
  ])('reads %i %i as %s', (high, low, code) => {
    expect(decodeTroubleCode(high, low)).toBe(code);
  });
});

describe('decodeTroubleCodes', () => {
  it('reads CAN answers, which begin with the number of codes', () => {
    expect(decodeTroubleCodes([[2, 0x03, 0x01, 0x01, 0x71]])).toEqual(['P0301', 'P0171']);
    expect(decodeTroubleCodes([[0]])).toEqual([]);
  });

  it('reads older answers, which are filled up with zeros', () => {
    expect(decodeTroubleCodes([[0x03, 0x01, 0, 0, 0, 0]])).toEqual(['P0301']);
    expect(
      decodeTroubleCodes([
        [0x03, 0x01, 0x03, 0x02, 0x03, 0x03],
        [0x01, 0x71, 0, 0, 0, 0],
      ]),
    ).toEqual(['P0301', 'P0302', 'P0303', 'P0171']);
  });

  it('combines control units and names each code once', () => {
    expect(
      decodeTroubleCodes([
        [1, 0x03, 0x01],
        [2, 0x03, 0x01, 0xc1, 0x00],
      ]),
    ).toEqual(['P0301', 'U0100']);
  });

  it('refuses an answer with fewer codes than announced', () => {
    expect(decodeTroubleCodes([[3, 0x03, 0x01]])).toBeUndefined();
  });
});

describe('decodeVin', () => {
  const VIN = 'WVWZZZ1KZ6W000001';

  it('reads the CAN format', () => {
    expect(decodeVin([[1, ...ascii(VIN)]])).toBe(VIN);
  });

  it('reads the older format, in any order', () => {
    const bytes = [0, 0, 0, ...ascii(VIN)];
    const lines = [0, 1, 2, 3, 4].map((index) => [
      index + 1,
      ...bytes.slice(index * 4, index * 4 + 4),
    ]);
    expect(decodeVin(lines.toReversed())).toBe(VIN);
  });

  it.each([
    ['nothing', []],
    ['an incomplete one', [[1, ...ascii('WVWZZZ1KZ6W')]]],
    ['placeholders', [[1, ...Array<number>(17).fill(0xff)]]],
  ])('refuses %s', (_, payloads) => {
    expect(decodeVin(payloads)).toBeUndefined();
  });
});

describe('decodeStatus', () => {
  it('reads warning light, number of codes and petrol monitors', () => {
    expect(decodeStatus([[0x82, 0x07, 0x65, 0x01]])).toEqual({
      warningLight: true,
      codeCount: 2,
      monitors: [
        { id: 'misfire', complete: true },
        { id: 'fuelSystem', complete: true },
        { id: 'components', complete: true },
        { id: 'catalyst', complete: false },
        { id: 'evaporativeSystem', complete: true },
        { id: 'oxygenSensor', complete: true },
        { id: 'oxygenSensorHeater', complete: true },
      ],
    });
  });

  it('knows that diesel engines have other monitors', () => {
    expect(decodeStatus([[0, 0x6e, 0xcb, 0x40]])?.monitors).toEqual([
      { id: 'fuelSystem', complete: false },
      { id: 'components', complete: false },
      { id: 'egrSystem', complete: true },
      { id: 'nmhcCatalyst', complete: true },
      { id: 'noxAftertreatment', complete: true },
      { id: 'boostPressure', complete: true },
      { id: 'particulateFilter', complete: false },
    ]);
  });

  it('refuses a short answer', () => {
    expect(decodeStatus([[0x82, 0x07]])).toBeUndefined();
  });
});

describe('readDiagnosis', () => {
  /** Answers as the adapter would send them. Everything else gets `NO DATA`. */
  const read = async (answers: Readonly<Record<string, string | string[]>>) => {
    const left = new Map(
      Object.entries(answers).map(([command, answer]) => [command, [answer].flat()]),
    );
    const sent: string[] = [];
    const diagnosis = await readDiagnosis((command: ElmCommand) => {
      sent.push(command);
      const queue = left.get(command);
      const raw = (queue && queue.length > 1 ? queue.shift() : queue?.[0]) ?? 'NO DATA';
      return Promise.resolve(parseResponse(command, raw));
    });
    return { diagnosis, sent };
  };

  it('tells an empty list from a list that could not be read', async () => {
    const silent = { '0101': '410100076500' };
    expect((await read(silent)).diagnosis).toMatchObject({
      stored: [],
      pending: undefined,
      permanent: undefined,
      freezeFrame: undefined,
    });
    expect((await read({})).diagnosis.stored).toBeUndefined();
    const contradiction = { '0101': '410181076500', '03': '4300' };
    expect((await read(contradiction)).diagnosis.stored).toBeUndefined();
  });

  it('asks again after a disturbed answer, but only once', async () => {
    const { diagnosis } = await read({ '07': ['CAN ERROR', '47010171'] });
    expect(diagnosis.pending).toEqual(['P0171']);
    const { sent } = await read({ '07': 'CAN ERROR' });
    expect(sent.filter((command) => command === '07')).toHaveLength(2);
  });

  it('reads the freeze frame with the values the car recorded', async () => {
    const { diagnosis } = await read({
      '020200': '4202000301',
      '020C00': '420C0016A8',
      '020500': '4205007A',
    });
    expect(diagnosis.freezeFrame).toEqual({
      code: 'P0301',
      values: { rpm: 1450, coolant: 82 },
    });
  });
});
