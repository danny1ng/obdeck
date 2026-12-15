import type { ElmCommand } from './commands';

export type ElmErrorCode =
  | 'NO_DATA'
  | 'STOPPED'
  | 'UNKNOWN_COMMAND'
  | 'UNABLE_TO_CONNECT'
  | 'CAN_ERROR'
  | 'BUS_INIT_ERROR'
  | 'UNEXPECTED_RESPONSE'
  | 'TIMEOUT';

export type ElmResult =
  /** One payload per answering ECU, without the mode and PID bytes. */
  | { readonly kind: 'data'; readonly payloads: readonly (readonly number[])[] }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'error'; readonly error: ElmErrorCode };

const ERRORS: readonly (readonly [RegExp, ElmErrorCode])[] = [
  [/^NODATA/, 'NO_DATA'],
  [/^STOPPED/, 'STOPPED'],
  [/^\?/, 'UNKNOWN_COMMAND'],
  [/^UNABLETOCONNECT/, 'UNABLE_TO_CONNECT'],
  [/^CANERROR/, 'CAN_ERROR'],
  [/^BUSINIT.*ERROR/, 'BUS_INIT_ERROR'],
];

const compact = (line: string) => line.replace(/\s/g, '').toUpperCase();

/** Progress messages may share a line with the actual answer. */
const stripProgress = (line: string) =>
  line.replace(/^SEARCHING\.*/, '').replace(/^BUSINIT:?\.*(OK)?(?!.*ERROR)/, '');

function toBytes(hex: string): number[] | undefined {
  if (hex.length % 2 !== 0 || !/^[0-9A-F]*$/.test(hex)) return undefined;
  return (hex.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16));
}

/** Parses everything the adapter sent for one command, without the `>` prompt. */
export function parseResponse(command: ElmCommand, raw: string): ElmResult {
  const lines = raw
    .replaceAll('\0', '')
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && compact(line) !== command);

  const isObd = !command.startsWith('AT');
  if (isObd) {
    const prefix = `41${command.slice(2)}`;
    const payloads = lines
      .map((line) => stripProgress(compact(line)))
      .filter((line) => line.startsWith(prefix))
      .map((line) => toBytes(line.slice(prefix.length)))
      .filter((bytes) => bytes !== undefined);
    if (payloads.length > 0) return { kind: 'data', payloads };
  }

  for (const line of lines) {
    const text = stripProgress(compact(line));
    const match = ERRORS.find(([pattern]) => pattern.test(text));
    if (match) return { kind: 'error', error: match[1] };
  }

  if (isObd || lines.length === 0) return { kind: 'error', error: 'UNEXPECTED_RESPONSE' };
  return { kind: 'text', text: lines.join('\n') };
}

/** Parses an `ATRV` answer such as `12.4V`. */
export function parseVoltage(text: string): number | undefined {
  const match = /^(\d{1,2}(?:\.\d+)?)\s*V?$/i.exec(text.trim());
  return match ? Number(match[1]) : undefined;
}
