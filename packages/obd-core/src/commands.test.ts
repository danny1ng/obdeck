import { describe, expect, it } from 'vitest';
import { CommandNotAllowedError, signalCommand, toCommand } from './commands';
import { SIGNALS } from './signals';

describe('toCommand', () => {
  it.each([
    ...['ATZ', 'ATI', 'AT@1', 'ATRV', '0100', '010C'],
    ...['0101', '03', '07', '0A', '0902', '020200', '020C00'],
  ])('accepts %s', (text) => {
    expect(toCommand(text)).toBe(text);
  });

  it.each([
    ['clearing trouble codes', '04'],
    ['clearing trouble codes with a parameter', '0400'],
    ['manufacturer-specific clearing', '14FFFFFF'],
    ['component control', '0800'],
    ['writing to an ECU', '2EF190'],
    ['ECU reset', '1101'],
    ['adapter settings that persist', 'ATPP0CSV23'],
    ['a second command after a line break', 'ATI\r04'],
    ['lower case', 'ati'],
    ['an empty command', ''],
  ])('rejects %s', (_, text) => {
    expect(() => toCommand(text)).toThrow(CommandNotAllowedError);
  });
});

it('builds an allowed command for every signal', () => {
  expect(SIGNALS.map(signalCommand)).toContain('010C');
});
