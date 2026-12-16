import type { MessageKey } from '../i18n/i18n';

const KNOWN: Readonly<Record<string, MessageKey>> = {
  p0300: 'codes.p0300',
  p0301: 'codes.p0301',
  p0302: 'codes.p0302',
  p0303: 'codes.p0303',
  p0304: 'codes.p0304',
  p0171: 'codes.p0171',
  p0172: 'codes.p0172',
  p0420: 'codes.p0420',
  p0430: 'codes.p0430',
  p0128: 'codes.p0128',
  p0442: 'codes.p0442',
  p0455: 'codes.p0455',
  p0101: 'codes.p0101',
  p0102: 'codes.p0102',
  p0113: 'codes.p0113',
  p0133: 'codes.p0133',
  p0401: 'codes.p0401',
  p0011: 'codes.p0011',
  p0500: 'codes.p0500',
  p0117: 'codes.p0117',
};

/** Plain-language description for frequent codes. Unknown ones get none, not a guess. */
export function codeDescription(code: string): MessageKey | undefined {
  return KNOWN[code.toLowerCase()];
}

/** The group of a code: its letter and, for P, C and B codes, the third character. */
export function codeSystem(code: string): MessageKey {
  const text = code.toUpperCase();
  const letter = text.slice(0, 1);
  const digit = text.slice(2, 3);
  if (letter === 'P') {
    if (digit === '1' || digit === '2') return 'codeSystem.fuelAir';
    if (digit === '3') return 'codeSystem.ignition';
    if (digit === '4') return 'codeSystem.emission';
    if (digit === '5') return 'codeSystem.speedIdle';
    if (digit === '6') return 'codeSystem.computer';
    if (digit === '7' || digit === '8' || digit === '9') return 'codeSystem.transmission';
    return 'codeSystem.powertrain';
  }
  if (letter === 'C') {
    if (digit === '0' || digit === '1') return 'codeSystem.brakes';
    if (digit === '3') return 'codeSystem.steering';
    return 'codeSystem.chassis';
  }
  if (letter === 'B') {
    const group = text.slice(1, 2);
    if (group === '1') return 'codeSystem.lighting';
    if (group === '2') return 'codeSystem.doors';
    if (group === '3') return 'codeSystem.airbag';
    return 'codeSystem.body';
  }
  if (letter === 'U') return 'codeSystem.network';
  return 'codeSystem.other';
}
