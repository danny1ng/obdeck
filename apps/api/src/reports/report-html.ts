import type { ReportSnapshot } from './report-model';
import {
  formatMeasurement,
  group,
  label,
  labelsFor,
  signalLabel,
  type ReportLabels,
} from './report-text';

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const text = (value: string | number | null | undefined) =>
  value === null || value === undefined || value === '' ? '—' : escapeHtml(String(value));

function formatDate(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(new Date(iso));
}

function verdictMark(kind: string | undefined): string {
  return kind === 'ok'
    ? '<span class="dot ok"></span>'
    : kind === 'warn'
      ? '<span class="diamond warn"></span>'
      : kind === 'bad'
        ? '<span class="dot bad"></span>'
        : '';
}

/** The whole report as one self-contained page. The public link serves exactly this. */
export function renderReportHtml(snapshot: ReportSnapshot): string {
  const labels = labelsFor(snapshot.language) as ReportLabels;
  const l = (key: string) => escapeHtml(label(labels, key));
  const signals = group(labels, 'signals');
  const verdicts = group(labels, 'verdict');
  const monitorNames = group(labels, 'monitors');
  const tl = (key: string) => label(labels, key);
  const lang = snapshot.language;
  const title = `${tl('title')} · ${snapshot.make} ${snapshot.model ?? ''}`.trim();

  const facts: [string, string][] = [
    [l('make'), text(snapshot.make)],
    [l('model'), text(snapshot.model)],
    [l('plate'), text(snapshot.plate)],
    [l('year'), text(snapshot.year)],
    [l('engine'), text(snapshot.engine)],
    [l('vin'), text(snapshot.vin)],
  ];

  const measurementRows = snapshot.measurements
    .map((item) => {
      const verdict = item.verdict ? (verdicts[item.verdict] ?? item.verdict) : '';
      const source = item.source !== 'adapter' ? ` (${tl('source.' + item.source)})` : '';
      return `<tr><th>${escapeHtml(signalLabel(snapshot, item.signal))}</th><td class="num">${escapeHtml(
        formatMeasurement(snapshot, item),
      )}${escapeHtml(source)}</td><td>${verdictMark(item.verdictKind)}${escapeHtml(
        verdict,
      )}</td></tr>`;
    })
    .join('');

  const codeList = (label: string, codes: readonly string[] | null) =>
    `<p><strong>${l(label)}:</strong> ${
      codes === null
        ? l('notAvailable')
        : codes.length === 0
          ? l('none')
          : escapeHtml(codes.join(', '))
    }</p>`;

  const freezeRows = (snapshot.freezeFrame ?? [])
    .map(
      ({ signal, value }) =>
        `<tr><th>${escapeHtml(signals[signal] ?? signal)}</th><td class="num">${escapeHtml(
          formatMeasurement(snapshot, { signal: signal as never, value }),
        )}</td></tr>`,
    )
    .join('');

  const monitors = snapshot.monitors
    .map(
      ({ id, complete }) =>
        `<li><span class="${complete ? 'dot ok' : 'diamond warn'}"></span> ${escapeHtml(
          monitorNames[id] ?? id,
        )} — ${l(complete ? 'complete' : 'incomplete')}</li>`,
    )
    .join('');

  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>${escapeHtml(title)}</title>
<style>
:root { color-scheme: light; }
body { margin: 0; padding: 2rem; font: 16px/1.45 -apple-system, "Segoe UI", Roboto, "DejaVu Sans", Arial, sans-serif; color: #16202a; background: #f4f6f8; }
main { max-width: 52rem; margin: 0 auto; background: #fff; padding: 2.5rem 3rem; border-radius: 10px; box-shadow: 0 1px 4px rgba(0,0,0,.12); }
header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #16202a; padding-bottom: .75rem; }
h1 { margin: 0; font-size: 1.6rem; }
h2 { margin: 1.8rem 0 .5rem; font-size: 1.15rem; border-bottom: 1px solid #d5dce2; padding-bottom: .25rem; }
header .workshop { font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: #4a5a68; }
dl.facts { display: grid; grid-template-columns: repeat(2, 1fr); gap: .35rem 2rem; margin: .8rem 0 0; }
dl.facts div { display: flex; gap: .5rem; }
dl.facts dt { color: #5b6b78; min-width: 8.5rem; }
dl.facts dd { margin: 0; font-weight: 600; }
table { width: 100%; border-collapse: collapse; margin-top: .5rem; }
th, td { text-align: left; padding: .35rem .5rem; border-bottom: 1px solid #e3e8ec; vertical-align: top; }
td.num { text-align: right; white-space: nowrap; font-weight: 600; }
.dot { display: inline-block; width: .6rem; height: .6rem; border-radius: 50%; margin-right: .35rem; background: #5b6b78; }
.dot.ok { background: #1f9d45; }
.dot.bad { background: #d23f36; }
.diamond { display: inline-block; width: .55rem; height: .55rem; transform: rotate(45deg); margin-right: .35rem; background: #c98a00; }
.note { color: #7a4a00; background: #fff6dd; padding: .5rem .75rem; border-radius: 6px; margin-top: .75rem; font-size: .9rem; }
.note.imported { color: #334; background: #eef2f7; }
ul.monitors { list-style: none; padding: 0; margin: .4rem 0 0; columns: 2; }
footer { margin-top: 2rem; color: #7a8894; font-size: .85rem; border-top: 1px solid #e3e8ec; padding-top: .6rem; }
@media print { body { background: #fff; padding: 0; } main { box-shadow: none; padding: 0; border-radius: 0; } }
</style>
</head>
<body>
<main>
<header><span class="workshop">${text(snapshot.workshop)}</span><h1>${l('title')}</h1></header>
<dl class="facts">${facts.map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join('')}</dl>
<p><strong>${l('customer')}:</strong> ${text(snapshot.customerName)} · <strong>${l('date')}:</strong> ${escapeHtml(formatDate(snapshot.startedAt, lang))} · <strong>${l('mileage')}:</strong> ${
    snapshot.mileageKm === null
      ? '—'
      : `${escapeHtml(String(snapshot.mileageKm))} ${l('km')}`
  }</p>
${snapshot.complaint ? `<h2>${l('complaint')}</h2><p>${escapeHtml(snapshot.complaint)}</p>` : ''}
${
  measurementRows
    ? `<h2>${l('measurements')}</h2><table><thead><tr><th>${l('signal')}</th><th>${l('value')}</th><th>${l('rating')}</th></tr></thead><tbody>${measurementRows}</tbody></table>`
    : ''
}
${
  snapshot.simulated
    ? `<p class="note">${l('simulated')}</p>`
    : snapshot.imported
      ? `<p class="note imported">${l('imported')}</p>`
      : ''
}
${
  snapshot.codes
    ? `<h2>${l('codes')}</h2>${
        snapshot.warningLight === null
          ? ''
          : `<p><strong>${l('warningLight')}:</strong> ${
              snapshot.warningLight ? '●' : '○'
            }</p>`
      }${codeList('stored', snapshot.codes.stored)}${codeList('pending', snapshot.codes.pending)}${codeList('permanent', snapshot.codes.permanent)}${
        snapshot.distanceSinceClearedKm === null
          ? ''
          : `<p><strong>${l('distance')}:</strong> ${escapeHtml(String(snapshot.distanceSinceClearedKm))} ${l('km')}</p>`
      }`
    : ''
}
${
  freezeRows
    ? `<h2>${l('freezeFrame')}${snapshot.freezeCode ? ` · ${escapeHtml(snapshot.freezeCode)}` : ''}</h2><table><tbody>${freezeRows}</tbody></table>`
    : ''
}
${monitors ? `<h2>${l('readiness')}</h2><ul class="monitors">${monitors}</ul>` : ''}
${snapshot.conclusion ? `<h2>${l('conclusion')}</h2><p>${escapeHtml(snapshot.conclusion)}</p>` : ''}
<footer>${l('title')} · ${text(snapshot.workshop)} · ${escapeHtml(formatDate(snapshot.builtAt, lang))}</footer>
</main>
</body>
</html>`;
}
