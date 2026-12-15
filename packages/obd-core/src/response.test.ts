import { describe, expect, it } from 'vitest';
import { toCommand } from './commands';
import { parseResponse, parseVoltage } from './response';

const parse = (command: string, raw: string) => parseResponse(toCommand(command), raw);

describe('parseResponse', () => {
  it.each([
    ['compact', '410C1AF8\r\r'],
    ['with spaces', '41 0C 1A F8 \r\r'],
    ['with echo', '010C\r410C1AF8\r\r'],
    ['with null bytes', '41\u00000C1A\0F8\r\r'],
    ['after a search', 'SEARCHING...\r410C1AF8\r\r'],
    ['on the search line', 'SEARCHING...410C1AF8\r\r'],
    ['after a K-line init', 'BUS INIT: ...OK\r410C1AF8\r\r'],
  ])('reads data %s', (_, raw) => {
    expect(parse('010C', raw)).toEqual({ kind: 'data', payloads: [[0x1a, 0xf8]] });
  });

  it('keeps one payload per ECU', () => {
    expect(parse('0100', '4100BE1FA813\r410080000000\r\r')).toEqual({
      kind: 'data',
      payloads: [
        [0xbe, 0x1f, 0xa8, 0x13],
        [0x80, 0, 0, 0],
      ],
    });
  });

  it.each([
    ['NO DATA', 'NO_DATA'],
    ['STOPPED', 'STOPPED'],
    ['?', 'UNKNOWN_COMMAND'],
    ['UNABLE TO CONNECT', 'UNABLE_TO_CONNECT'],
    ['SEARCHING...UNABLE TO CONNECT', 'UNABLE_TO_CONNECT'],
    ['CAN ERROR', 'CAN_ERROR'],
    ['BUS INIT: ...ERROR', 'BUS_INIT_ERROR'],
    ['410D32', 'UNEXPECTED_RESPONSE'],
    ['410C1', 'UNEXPECTED_RESPONSE'],
    ['', 'UNEXPECTED_RESPONSE'],
  ])('maps %j to %s', (raw, error) => {
    expect(parse('010C', `${raw}\r\r`)).toEqual({ kind: 'error', error });
  });

  it('returns adapter answers as text', () => {
    expect(parse('ATI', 'ATI\rELM327 v2.2\r\r')).toEqual({
      kind: 'text',
      text: 'ELM327 v2.2',
    });
  });
});

describe('parseVoltage', () => {
  it.each([
    ['12.4V', 12.4],
    ['9.8 V', 9.8],
    ['14.2', 14.2],
  ])('reads %s', (text, expected) => {
    expect(parseVoltage(text)).toBe(expected);
  });

  it('rejects other text', () => {
    expect(parseVoltage('OK')).toBeUndefined();
  });
});
