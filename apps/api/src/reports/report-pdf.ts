import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import PDFDocument from 'pdfkit';
import type { ReportSnapshot } from './report-model';
import { formatMeasurement, group, label, labelsFor, signalLabel } from './report-text';

const require = createRequire(import.meta.url);

function fontPath(name: string): string {
  const root = dirname(require.resolve('dejavu-fonts-ttf/package.json'));
  return join(root, 'ttf', name);
}

const PAGE = { size: 'A4' as const, margin: 50 };
const INK = '#16202a';
const DIM = '#5b6b78';
const LINE = '#d5dce2';

/** Draws the same content as the HTML page with pdfkit and DejaVu fonts. */
export function renderReportPdf(snapshot: ReportSnapshot): Promise<Buffer> {
  const labels = labelsFor(snapshot.language) as Record<
    string,
    string | Record<string, string>
  >;
  const l = (key: string) => label(labels, key);
  const signals = group(labels, 'signals');
  const verdicts = group(labels, 'verdict');
  const monitorNames = group(labels, 'monitors');

  const doc = new PDFDocument({
    ...PAGE,
    bufferPages: true,
    info: {
      Title: `${l('title')} · ${snapshot.make} ${snapshot.model ?? ''}`.trim(),
      Author: snapshot.workshop,
      CreationDate: new Date(snapshot.builtAt),
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const width = doc.page.width - PAGE.margin * 2;
  const left = PAGE.margin;
  const bottom = () => doc.page.height - PAGE.margin - 24;

  doc.registerFont('regular', fontPath('DejaVuSans.ttf'));
  doc.registerFont('bold', fontPath('DejaVuSans-Bold.ttf'));
  doc.font('regular').fontSize(10).fillColor(INK);

  const ensure = (height: number) => {
    if (doc.y + height > bottom()) doc.addPage();
  };
  const heading = (text: string) => {
    ensure(34);
    doc.moveDown(0.8);
    doc.font('bold').fontSize(12).fillColor(INK).text(text, left, doc.y, { width });
    doc.moveDown(0.2);
    doc
      .moveTo(left, doc.y)
      .lineTo(left + width, doc.y)
      .strokeColor(LINE)
      .lineWidth(0.8)
      .stroke();
    doc.moveDown(0.4);
    doc.font('regular').fontSize(10);
  };
  const paragraph = (text: string) => {
    doc.fillColor(INK).text(text, left, doc.y, { width });
    doc.moveDown(0.4);
  };
  const fact = (label: string, value: string) => {
    ensure(15);
    const y = doc.y;
    doc
      .font('regular')
      .fillColor(DIM)
      .text(`${label}: `, left, y, { width, continued: true });
    doc.font('bold').fillColor(INK).text(value);
    doc.font('regular');
  };
  const row = (cells: readonly [string, string, string], bold = false) => {
    ensure(16);
    const y = doc.y;
    const col = [left, left + width * 0.55, left + width * 0.8];
    const [a, b, c] = cells;
    doc.font(bold ? 'bold' : 'regular').fillColor(bold ? DIM : INK);
    doc.text(a, col[0]!, y, { width: width * 0.55 - 6 });
    doc.text(b, col[1]!, y, { width: width * 0.25 - 6, align: 'right' });
    doc.text(c, col[2]!, y, { width: width * 0.2 });
    const after = Math.max(doc.y, y + 12);
    doc
      .moveTo(left, after + 3)
      .lineTo(left + width, after + 3)
      .strokeColor('#e3e8ec')
      .lineWidth(0.6)
      .stroke();
    doc.y = after + 6;
  };

  // Header
  doc
    .font('bold')
    .fontSize(9)
    .fillColor(DIM)
    .text(snapshot.workshop.toUpperCase(), left, doc.y);
  doc
    .font('bold')
    .fontSize(20)
    .fillColor(INK)
    .text(l('title'), left, doc.y + 2);
  doc
    .moveTo(left, doc.y + 6)
    .lineTo(left + width, doc.y + 6)
    .strokeColor(INK)
    .lineWidth(1.5)
    .stroke();
  doc.y += 16;
  doc.font('regular').fontSize(10);

  doc.fillColor(INK);
  fact(l('customer'), snapshot.customerName);
  fact(
    l('date'),
    new Intl.DateTimeFormat(snapshot.language, { dateStyle: 'medium' }).format(
      new Date(snapshot.startedAt),
    ),
  );
  fact(
    l('mileage'),
    snapshot.mileageKm === null ? '—' : `${snapshot.mileageKm} ${l('km')}`,
  );

  heading(l('vehicle'));
  fact(l('make'), snapshot.make);
  fact(l('model'), snapshot.model ?? '—');
  fact(l('plate'), snapshot.plate ?? '—');
  fact(l('year'), snapshot.year === null ? '—' : String(snapshot.year));
  fact(l('engine'), snapshot.engine ?? '—');
  fact(l('vin'), snapshot.vin ?? '—');

  if (snapshot.complaint) {
    heading(l('complaint'));
    paragraph(snapshot.complaint);
  }

  if (snapshot.measurements.length > 0) {
    heading(l('measurements'));
    row([l('signal'), l('value'), l('rating')], true);
    for (const item of snapshot.measurements) {
      const rating = item.verdict ? (verdicts[item.verdict] ?? item.verdict) : '—';
      const source =
        item.source !== 'adapter'
          ? ` (${String(labels['source'] ? (labels['source'] as Record<string, string>)[item.source] : item.source)})`
          : '';
      row([
        signalLabel(snapshot, item.signal),
        `${formatMeasurement(snapshot, item)}${source}`,
        rating,
      ]);
    }
  }
  if (snapshot.simulated || snapshot.imported) {
    doc.moveDown(0.3);
    doc
      .fontSize(9)
      .fillColor('#7a4a00')
      .text(l(snapshot.simulated ? 'simulated' : 'imported'), left, doc.y, { width });
    doc.fontSize(10).fillColor(INK);
  }

  if (snapshot.codes) {
    heading(l('codes'));
    if (snapshot.warningLight !== null) {
      fact(l('warningLight'), snapshot.warningLight ? '●' : '○');
    }
    const list = (label: string, codes: readonly string[] | null) =>
      fact(
        label,
        codes === null
          ? l('notAvailable')
          : codes.length === 0
            ? l('none')
            : codes.join(', '),
      );
    list(l('stored'), snapshot.codes.stored);
    list(l('pending'), snapshot.codes.pending);
    list(l('permanent'), snapshot.codes.permanent);
    if (snapshot.distanceSinceClearedKm !== null) {
      fact(l('distance'), `${snapshot.distanceSinceClearedKm} ${l('km')}`);
    }
  }

  if (snapshot.freezeFrame && snapshot.freezeFrame.length > 0) {
    heading(
      `${l('freezeFrame')}${snapshot.freezeCode ? ` · ${snapshot.freezeCode}` : ''}`,
    );
    for (const { signal, value } of snapshot.freezeFrame) {
      fact(
        signals[signal] ?? signal,
        formatMeasurement(snapshot, { signal: signal as never, value }),
      );
    }
  }

  if (snapshot.monitors.length > 0) {
    heading(l('readiness'));
    for (const { id, complete } of snapshot.monitors) {
      fact(monitorNames[id] ?? id, l(complete ? 'complete' : 'incomplete'));
    }
  }

  if (snapshot.conclusion) {
    heading(l('conclusion'));
    paragraph(snapshot.conclusion);
  }

  // Page numbers once all pages exist.
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    doc
      .font('regular')
      .fontSize(8)
      .fillColor(DIM)
      .text(
        `${l('title')} · ${snapshot.workshop} · ${l('page')} ${index - range.start + 1}/${range.count}`,
        left,
        doc.page.height - PAGE.margin + 8,
        {
          width,
          align: 'right',
          lineBreak: false,
        },
      );
  }
  doc.end();
  return finished;
}
