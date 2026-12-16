import type { Inspection } from '@obdeck/contracts';
import { describe, expect, it } from 'vitest';
import { renderReportHtml } from '../src/reports/report-html';
import { renderReportPdf } from '../src/reports/report-pdf';
import { buildSnapshot } from '../src/reports/report-snapshot';

const inspection: Inspection = {
  id: '019b0000-0000-7000-8000-000000000001',
  vehicleId: '019b0000-0000-7000-8000-000000000002',
  status: 'completed',
  startedAt: '2026-12-15T10:00:00.000Z',
  mileageKm: 125_840,
  complaint: 'Springt morgens schlecht an',
  conclusion: 'Batterie prüfen.',
  measurements: [
    {
      signal: 'battery',
      value: 12.2,
      takenAt: '2026-12-15T10:05:00.000Z',
      source: 'adapter',
    },
    {
      signal: 'cranking',
      value: 9.1,
      takenAt: '2026-12-15T10:05:30.000Z',
      source: 'emulator',
    },
  ],
  diagnosis: {
    readAt: '2026-12-15T10:07:00.000Z',
    source: 'adapter',
    vin: 'DEM00000000000002',
    warningLight: true,
    stored: ['P0301'],
    pending: [],
    permanent: null,
    freezeFrame: {
      code: 'P0301',
      values: [{ signal: 'rpm', value: 1_450 }],
    },
    monitors: [{ id: 'catalyst', complete: false }],
    distanceSinceClearedKm: 63,
  },
  revision: 3,
  updatedAt: '2026-12-15T10:10:00.000Z',
};

const snapshotFor = (language: 'de' | 'en' | 'ru') =>
  buildSnapshot({
    language,
    workshop: 'Werkstatt Nord',
    inspection,
    vehicle: {
      make: 'VW',
      model: 'Golf VII',
      plate: 'B-XX 123',
      year: 2015,
      engine: '1.4 TSI CZCA',
      vin: null,
    },
    customerName: 'Anna Beispiel',
    builtAt: '2026-12-16T11:00:00.000Z',
  });

describe('report snapshot', () => {
  it('contains what the report shows and no internal ids', () => {
    const snapshot = snapshotFor('de');
    expect(snapshot.vin).toBe('DEM00000000000002');
    expect(snapshot.measurements[0]).toEqual({
      signal: 'battery',
      value: 12.2,
      takenAt: '2026-12-15T10:05:00.000Z',
      source: 'adapter',
      verdict: 'checkWeak',
      verdictKind: 'warn',
    });
    expect(snapshot.simulated).toBe(true);
    expect(snapshot.imported).toBe(false);
    const json = JSON.stringify(snapshot);
    expect(json).not.toContain(inspection.id);
    expect(json).not.toContain(inspection.vehicleId);
    expect(json).not.toContain('019b0000');
  });
});

describe('report rendering', () => {
  it('renders German, English and Russian pages with ratings and codes', () => {
    const de = renderReportHtml(snapshotFor('de'));
    expect(de).toContain('Prüfbericht');
    expect(de).toContain('Schwach');
    expect(de).toContain('P0301');
    expect(de).toContain('12,2 V');
    expect(de).toContain('Katalysator');
    expect(de).toContain('Enthält simulierte Werte');

    const ru = renderReportHtml(snapshotFor('ru'));
    expect(ru).toContain('Отчёт об осмотре');
    expect(ru).toContain('12,2 В');
    expect(ru).toContain('Слабо');
    expect(ru).toContain('Катализатор');
    expect(ru).toContain('Не пройден');
    expect(ru).toContain('Тесты готовности');
  });

  it('escapes markup from customer text', () => {
    const html = renderReportHtml({
      ...snapshotFor('en'),
      complaint: '<img src=x onerror=alert(1)>',
      conclusion: 'A & B "quoted"',
    });
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('A &amp; B &quot;quoted&quot;');
  });

  it('draws a PDF with Cyrillic text using the bundled DejaVu fonts', async () => {
    const pdf = await renderReportPdf(snapshotFor('ru'));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1')).toContain('DejaVuSans');
    expect(pdf.byteLength).toBeGreaterThan(3_000);
  });
});
