import { vin as vinSchema } from '@obdeck/contracts';

export type ImportSignal =
  'battery' | 'alternator' | 'coolant' | 'rpm' | 'speed' | 'load' | 'maf' | 'map';

export type CodeList = 'stored' | 'pending' | 'permanent';

export interface ImportedCode {
  readonly code: string;
  readonly list: CodeList;
  readonly description: string | undefined;
}

export interface ImportedValue {
  readonly signal: ImportSignal;
  readonly value: number;
  /** The unit as written, for example `V` or `об/мин`. */
  readonly unit: string;
  /** The original line, shown in the review list. */
  readonly text: string;
}

export interface ParsedReport {
  readonly vin: string | undefined;
  /** `yyyy-mm-dd`, when the text names a date. */
  readonly date: string | undefined;
  readonly codes: readonly ImportedCode[];
  readonly values: readonly ImportedValue[];
  readonly unrecognized: readonly string[];
}

const VIN_TOKEN = /(?<![A-Z0-9])([A-HJ-NPR-Z0-9]{17})(?![A-Z0-9])/;
const CODE_TOKEN = /(?<![A-Z0-9])([PCBU][0-3][0-9A-F]{3})(?![A-Z0-9])/g;
const ANY_CODE = /[PCBU][0-3][0-9A-F]{3}/;
const NUMBER_UNIT =
  /(-?\d+(?:[.,]\d+)?)\s*(°C|°С|V|В|rpm|U\/min|об\/мин|km\/h|км\/ч|g\/s|г\/с|kPa|кПа|%)/i;

const LABELS: readonly (readonly [ImportSignal, RegExp, RegExp])[] = [
  [
    'alternator',
    /alternat|generator|генератор|зарядк|charging|lichtmaschine/i,
    /^(V|В)$/i,
  ],
  ['battery', /batter|аккум|батаре|spannung|напряж/i, /^(V|В)$/i],
  ['coolant', /coolant|kühlmittel|охлажд|(?:^|\s)ож(?:\s|$)/i, /^(°C|°С)$/i],
  ['rpm', /rpm|drehzahl|engine speed|оборот|об\/мин/i, /^(rpm|U\/min|об\/мин)$/i],
  ['speed', /speed|geschwindigkeit|скорост/i, /^(km\/h|км\/ч)$/i],
  ['load', /load|last|нагрузк/i, /^%$/],
  ['maf', /maf|air flow|luftmasse|расход воздуха|массов\w* воздух/i, /^(g\/s|г\/с)$/i],
  [
    'map',
    /\bmap\b|intake pressure|saugrohr|давлени\w* впуск|давлени\w* коллектор/i,
    /^(kPa|кПа)$/i,
  ],
];

function contextOf(line: string, previous: CodeList): CodeList {
  if (/pending|ausstehend|ожидающ/i.test(line)) return 'pending';
  if (/permanent|постоянн/i.test(line)) return 'permanent';
  if (/stored|gespeichert|сохран[её]нн/i.test(line)) return 'stored';
  return previous;
}

function parseDate(line: string): string | undefined {
  const german = /\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/.exec(line);
  if (german) return validDate(Number(german[3]), Number(german[2]), Number(german[1]));
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(line);
  return iso ? validDate(Number(iso[1]), Number(iso[2]), Number(iso[3])) : undefined;
}

function validDate(year: number, month: number, day: number): string | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }
  return date.toISOString().slice(0, 10);
}

function parseValue(line: string): Omit<ImportedValue, 'text'> | undefined {
  const match = NUMBER_UNIT.exec(line);
  if (!match) return undefined;
  const label = line.slice(0, match.index);
  const unit = match[2]!;
  const value = Number(match[1]!.replace(',', '.'));
  if (!Number.isFinite(value)) return undefined;
  const entry = LABELS.find(
    ([, labelPattern, unitPattern]) => labelPattern.test(label) && unitPattern.test(unit),
  );
  return entry ? { signal: entry[0], value, unit } : undefined;
}

/**
 * Extracts VIN, date, trouble codes and measurements from arbitrary pasted text.
 * Nothing is guessed: lines that do not match a rule end up in `unrecognized`.
 */
export function parseReport(text: string): ParsedReport {
  let vin: string | undefined;
  let date: string | undefined;
  let context: CodeList = 'stored';
  const codes: ImportedCode[] = [];
  const values: ImportedValue[] = [];
  const unrecognized: string[] = [];

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (line === '') continue;
    context = contextOf(line, context);
    let matched = false;

    const upper = line.toUpperCase();
    const vinMatch = VIN_TOKEN.exec(upper);
    if (vinMatch && vinSchema.safeParse(vinMatch[1]).success) {
      vin ??= vinMatch[1];
      matched = true;
    }

    const foundDate = parseDate(line);
    if (foundDate) {
      date ??= foundDate;
      matched = true;
    }

    for (const codeMatch of line.matchAll(CODE_TOKEN)) {
      const code = codeMatch[1]!;
      const rest = line.slice((codeMatch.index ?? 0) + code.length);
      const next = rest.search(ANY_CODE);
      const description = (next === -1 ? rest : rest.slice(0, next))
        .replace(/^[\s:;,\-–—]+|[\s:;,\-–—]+$/g, '')
        .slice(0, 160);
      codes.push({
        code,
        list: contextOf(line, context),
        description: description === '' ? undefined : description,
      });
      matched = true;
    }

    const value = parseValue(line);
    if (value) {
      values.push({ ...value, text: line });
      matched = true;
    }

    if (!matched) unrecognized.push(line);
  }

  return { vin, date, codes, values, unrecognized };
}
