import type { ReadingId } from '@obdeck/obd-core';
import { useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { HISTORY_MS, useSessionStore, type HistoryPoint } from '../session/session-store';
import { formatReading } from './format';

interface TraceConfig {
  readonly id: ReadingId;
  readonly min: number;
  readonly max: number;
}

const TRACES: readonly TraceConfig[] = [
  { id: 'rpm', min: 0, max: 7_000 },
  { id: 'voltage', min: 8, max: 16 },
  { id: 'load', min: 0, max: 100 },
];

const WIDTH = 1_000;
const HEIGHT = 200;
/** A longer pause means the connection was interrupted, so the line is broken. */
const GAP_MS = 1_000;

function toPath(
  history: readonly HistoryPoint[],
  end: number,
  { id, min, max }: TraceConfig,
): string {
  let path = '';
  let previous: number | undefined;
  for (const { at, values } of history) {
    const value = values[id];
    if (value === undefined) continue;
    const x = WIDTH * (1 - (end - at) / HISTORY_MS);
    const y = HEIGHT * (1 - (Math.min(max, Math.max(min, value)) - min) / (max - min));
    const connected = previous !== undefined && at - previous < GAP_MS;
    path += `${connected ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    previous = at;
  }
  return path;
}

function valueAt(history: readonly HistoryPoint[], at: number, id: ReadingId) {
  const point = history.findLast((item) => item.at <= at);
  return point && at - point.at < GAP_MS ? point.values[id] : undefined;
}

export function Traces() {
  const { t, i18n } = useTranslation();
  const history = useSessionStore((state) => state.history);
  const [cursor, setCursor] = useState<number>();
  const end = history.at(-1)?.at ?? 0;

  const follow = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setCursor(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
  };

  const describeCursor = (id: ReadingId) => {
    if (cursor === undefined) return null;
    const age = (1 - cursor) * HISTORY_MS;
    const value = valueAt(history, end - age, id);
    return t('dashboard.secondsAgo', {
      seconds: Math.round(age / 1_000),
      value: value === undefined ? '–' : formatReading(id, value, i18n.language),
    });
  };

  return (
    <section className="grid grid-rows-[auto_repeat(3,minmax(5.5rem,1fr))] gap-3">
      <h2 className="text-dim">{t('dashboard.lastMinute')}</h2>
      {TRACES.map((trace) => (
        <figure key={trace.id} className="grid grid-rows-[auto_1fr] gap-1.5">
          <figcaption className="flex gap-3 text-lg">
            {t(`signals.${trace.id}`)}
            <span className="text-dim">{t(`units.${trace.id}`)}</span>
            <span className="ml-auto">{describeCursor(trace.id)}</span>
          </figcaption>
          <div className="grid grid-cols-[1fr_3rem] gap-2">
            <svg
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={t(`signals.${trace.id}`)}
              className="h-0 min-h-full w-full touch-pan-y rounded bg-face *:[vector-effect:non-scaling-stroke]"
              onPointerMove={follow}
              onPointerLeave={() => setCursor(undefined)}
            >
              <line x2={WIDTH} y1={HEIGHT / 2} y2={HEIGHT / 2} className="stroke-line" />
              <path
                d={toPath(history, end, trace)}
                className="fill-none stroke-trace stroke-2"
                strokeLinejoin="round"
              />
              {cursor !== undefined && (
                <line
                  x1={cursor * WIDTH}
                  x2={cursor * WIDTH}
                  y2={HEIGHT}
                  className="stroke-ink"
                />
              )}
            </svg>
            <div
              aria-hidden="true"
              className="flex flex-col justify-between text-sm leading-none text-dim"
            >
              <span>{trace.max}</span>
              <span>{(trace.min + trace.max) / 2}</span>
              <span>{trace.min}</span>
            </div>
          </div>
        </figure>
      ))}
    </section>
  );
}
