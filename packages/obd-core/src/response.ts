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

/**
 * Puts answers together that did not fit into one CAN frame. The adapter prints the length,
 * then numbered frames: `014`, `0:490201…`, `1:…`. Without headers the frames of two control
 * units look alike, so anything but one complete sequence after the other is refused.
 */
function joinFrames(lines: readonly string[]): string[] | undefined {
  const messages: string[] = [];
  let open: { readonly digits: number; text: string; next: number } | undefined;
  for (const line of lines) {
    if (/^[0-9A-F]{3}$/.test(line)) {
      if (open) return undefined;
      open = { digits: Number.parseInt(line, 16) * 2, text: '', next: 0 };
      continue;
    }
    const frame = /^([0-9A-F]):([0-9A-F]*)$/.exec(line);
    if (!frame) {
      messages.push(line);
      continue;
    }
    if (!open || Number.parseInt(frame[1]!, 16) !== open.next) return undefined;
    open.text += frame[2]!;
    open.next = (open.next + 1) % 16;
    if (open.text.length >= open.digits) {
      messages.push(open.text.slice(0, open.digits));
      open = undefined;
    }
  }
  return open ? undefined : messages;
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
    // The answer repeats the request with 0x40 added to the service.
    const prefix = `4${command.slice(1)}`;
    const messages = joinFrames(lines.map((line) => stripProgress(compact(line))));
    const payloads = (messages ?? [])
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
