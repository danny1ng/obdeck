import { Component, computed, inject, signal } from '@angular/core';
import type { ReadingId } from '@obdeck/obd-core';
import { I18n } from '../i18n/i18n';
import { HISTORY_MS, SessionStore, type HistoryPoint } from '../session/session-store';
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

@Component({
  selector: 'app-traces',
  host: { class: 'grid grid-rows-[auto_repeat(3,minmax(5.5rem,1fr))] gap-3' },
  template: `
    <h2 class="text-dim">{{ t('dashboard.lastMinute') }}</h2>
    @for (trace of traces(); track trace.id) {
      <figure class="grid grid-rows-[auto_1fr] gap-1.5">
        <figcaption class="flex gap-3 text-lg">
          {{ trace.label }}
          <span class="text-dim">{{ trace.unit }}</span>
          <span class="ml-auto">{{ trace.underCursor }}</span>
        </figcaption>
        <div class="grid grid-cols-[1fr_3rem] gap-2">
          <svg
            [attr.viewBox]="'0 0 ' + width + ' ' + height"
            preserveAspectRatio="none"
            role="img"
            [attr.aria-label]="trace.label"
            class="h-0 min-h-full w-full touch-pan-y rounded bg-face *:[vector-effect:non-scaling-stroke]"
            (pointermove)="follow($event)"
            (pointerleave)="cursor.set(undefined)"
          >
            <line
              [attr.x2]="width"
              [attr.y1]="height / 2"
              [attr.y2]="height / 2"
              class="stroke-line"
            />
            <path
              [attr.d]="trace.path"
              class="fill-none stroke-trace stroke-2"
              stroke-linejoin="round"
            />
            @if (cursor() !== undefined) {
              <line
                [attr.x1]="cursor()! * width"
                [attr.x2]="cursor()! * width"
                [attr.y2]="height"
                class="stroke-ink"
              />
            }
          </svg>
          <div
            aria-hidden="true"
            class="flex flex-col justify-between text-sm leading-none text-dim"
          >
            <span>{{ trace.max }}</span>
            <span>{{ (trace.min + trace.max) / 2 }}</span>
            <span>{{ trace.min }}</span>
          </div>
        </div>
      </figure>
    }
  `,
})
export class Traces {
  readonly #store = inject(SessionStore);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.translate;
  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  /** Position of the pointer, from 0 to 1. */
  protected readonly cursor = signal<number | undefined>(undefined);

  protected readonly traces = computed(() => {
    const history = this.#store.history();
    const end = history.at(-1)?.at ?? 0;
    return TRACES.map((trace) => ({
      ...trace,
      label: this.t(`signals.${trace.id}`),
      unit: this.t(`units.${trace.id}`),
      path: toPath(history, end, trace),
      underCursor: this.#describeCursor(history, end, trace.id),
    }));
  });

  protected follow(event: PointerEvent): void {
    const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
    this.cursor.set(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
  }

  #describeCursor(history: readonly HistoryPoint[], end: number, id: ReadingId): string {
    const cursor = this.cursor();
    if (cursor === undefined) return '';
    const age = (1 - cursor) * HISTORY_MS;
    const value = valueAt(history, end - age, id);
    return this.t('dashboard.secondsAgo', {
      seconds: Math.round(age / 1_000),
      value: value === undefined ? '–' : formatReading(id, value, this.#i18n.language()),
    });
  }
}
