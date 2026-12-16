import { SIGNALS, type Signal } from './signals';

declare const allowed: unique symbol;

/** A command that passed the allowlist. Only `toCommand` can create one. */
export type ElmCommand = string & { readonly [allowed]: true };

export const INIT_COMMANDS = ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATSP0'] as const;
export const MASK_COMMANDS = ['0100', '0120', '0140'] as const;

const pidText = (signal: Signal) =>
  signal.pid.toString(16).toUpperCase().padStart(2, '0');
const signalText = (signal: Signal) => `01${pidText(signal)}`;

/** Services that read stored data. Service 04 clears it and must never be added. */
const DIAGNOSIS_COMMANDS = [
  '0101',
  '0131',
  '03',
  '07',
  '0A',
  '0902',
  '020200',
  ...SIGNALS.map((signal) => `02${pidText(signal)}00`),
];

const ALLOWLIST: ReadonlySet<string> = new Set([
  ...INIT_COMMANDS,
  'ATI',
  'AT@1',
  'ATRV',
  ...MASK_COMMANDS,
  ...SIGNALS.map(signalText),
  ...DIAGNOSIS_COMMANDS,
]);

export class CommandNotAllowedError extends Error {
  override readonly name = 'CommandNotAllowedError';
  constructor(text: string) {
    super(`Command is not on the read-only allowlist: ${JSON.stringify(text)}`);
  }
}

export function isAllowed(text: string): text is ElmCommand {
  return ALLOWLIST.has(text);
}

export function toCommand(text: string): ElmCommand {
  if (!isAllowed(text)) throw new CommandNotAllowedError(text);
  return text;
}

export function signalCommand(signal: Signal): ElmCommand {
  return toCommand(signalText(signal));
}
