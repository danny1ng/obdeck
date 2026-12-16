import { describe, expect, it } from 'vitest';
import { parseReport } from './parse-report';

const GERMAN = `Prüfprotokoll vom 14.12.2026
FIN: WVWZZZ1KZ6W000001
Motorsteuergerät
Gespeicherte Codes:
P0301 Fehlzündung Zylinder 1
P0171 Gemisch zu mager, Bank 1
Ausstehende Codes: P0301
Kühlmitteltemperatur 89 °C
Batteriespannung: 12,5 V
Generator 14,2 V
Drehzahl 812 U/min
Geschwindigkeit 32 km/h
Motorlast 17 %
Luftmasse 1,7 g/s
Saugrohrdruck 43 kPa
Dieser Satz ist kein Messwert.`;

describe('parseReport', () => {
  const report = parseReport(GERMAN);

  it('finds the VIN and the date', () => {
    expect(report.vin).toBe('WVWZZZ1KZ6W000001');
    expect(report.date).toBe('2026-12-14');
  });

  it('collects codes with their list and text', () => {
    expect(report.codes).toEqual([
      { code: 'P0301', list: 'stored', description: 'Fehlzündung Zylinder 1' },
      { code: 'P0171', list: 'stored', description: 'Gemisch zu mager, Bank 1' },
      { code: 'P0301', list: 'pending', description: undefined },
    ]);
  });

  it('recognizes measurements by label and unit', () => {
    expect(report.values.map(({ signal, value, unit }) => [signal, value, unit])).toEqual(
      [
        ['coolant', 89, '°C'],
        ['battery', 12.5, 'V'],
        ['alternator', 14.2, 'V'],
        ['rpm', 812, 'U/min'],
        ['speed', 32, 'km/h'],
        ['load', 17, '%'],
        ['maf', 1.7, 'g/s'],
        ['map', 43, 'kPa'],
      ],
    );
  });

  it('keeps lines it cannot read, without guessing', () => {
    expect(report.unrecognized).toEqual([
      'Motorsteuergerät',
      'Gespeicherte Codes:',
      'Dieser Satz ist kein Messwert.',
    ]);
  });

  it('reads Russian and English text', () => {
    const russian = parseReport(`Напряжение аккумулятора 12,2 В
Зарядка генератора: 14,3 В
Температура ОЖ 90 °С
Обороты двигателя 800 об/мин
Код P0420
Постоянные коды: P0302`);
    expect(russian.values).toEqual([
      {
        signal: 'battery',
        value: 12.2,
        unit: 'В',
        text: 'Напряжение аккумулятора 12,2 В',
      },
      {
        signal: 'alternator',
        value: 14.3,
        unit: 'В',
        text: 'Зарядка генератора: 14,3 В',
      },
      { signal: 'coolant', value: 90, unit: '°С', text: 'Температура ОЖ 90 °С' },
      {
        signal: 'rpm',
        value: 800,
        unit: 'об/мин',
        text: 'Обороты двигателя 800 об/мин',
      },
    ]);
    expect(russian.codes.map(({ code, list }) => [code, list])).toEqual([
      ['P0420', 'stored'],
      ['P0302', 'permanent'],
    ]);

    const english = parseReport('Engine speed 650 rpm\nStatus: Pending codes\nU0100');
    expect(english.values.map(({ signal, value }) => [signal, value])).toEqual([
      ['rpm', 650],
    ]);
    expect(english.codes).toEqual([
      { code: 'U0100', list: 'pending', description: undefined },
    ]);
  });

  it('does not take a wrong unit for a known signal', () => {
    expect(parseReport('Battery voltage 12 V 90 °C').values[0]).toMatchObject({
      signal: 'battery',
      value: 12,
    });
    expect(parseReport('Kühlmitteltemperatur 89 km/h').values).toEqual([]);
  });

  it('ignores invalid VINs and dates', () => {
    const report = parseReport('VIN WVWZZZ1KZ6W00000O\n31.02.2026');
    expect(report.vin).toBeUndefined();
    expect(report.date).toBeUndefined();
    expect(report.unrecognized).toHaveLength(2);
  });
});
