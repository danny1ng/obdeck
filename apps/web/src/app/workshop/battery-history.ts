import { Component, computed, inject, input } from '@angular/core';
import { formatReading } from '../dashboard/format';
import { I18n } from '../i18n/i18n';

export interface BatteryPoint {
  readonly takenAt: string;
  readonly value: number;
}

const HEIGHT = 190;
const TOP = 30;
const BOTTOM = 30;
/** Closer dates would overlap, in percent of the width. */
const DATE_GAP = 16;

/** Resting voltage of the battery from visit to visit. Needs at least two points. */
@Component({
  selector: 'app-battery-history',
  host: { class: 'block' },
  template: `
    <svg
      role="img"
      [attr.aria-label]="summary()"
      [attr.height]="height"
      class="w-full overflow-visible"
    >
      @for (line of chart().grid; track line.volts) {
        <line
          x1="3rem"
          x2="100%"
          [attr.y1]="line.y"
          [attr.y2]="line.y"
          class="stroke-line"
        />
        <text x="0" [attr.y]="line.y + 5" class="fill-dim text-sm">{{ line.label }}</text>
      }
      @for (line of chart().lines; track $index) {
        <line
          [attr.x1]="line.x1 + '%'"
          [attr.y1]="line.y1"
          [attr.x2]="line.x2 + '%'"
          [attr.y2]="line.y2"
          class="stroke-trace stroke-2"
        />
      }
      @for (point of chart().points; track $index) {
        <circle
          [attr.cx]="point.x + '%'"
          [attr.cy]="point.y"
          r="5"
          class="fill-trace stroke-panel stroke-2"
        />
        <text
          [attr.x]="point.x + '%'"
          [attr.y]="point.y - 12"
          text-anchor="middle"
          class="fill-ink text-lg font-semibold"
        >
          {{ point.label }}
        </text>
        @if (point.date) {
          <text
            [attr.x]="point.x + '%'"
            [attr.y]="height - 4"
            text-anchor="middle"
            class="fill-dim text-sm"
          >
            {{ point.date }}
          </text>
        }
      }
    </svg>
  `,
})
export class BatteryHistory {
  /** From the oldest to the newest. */
  readonly points = input.required<readonly BatteryPoint[]>();

  readonly #i18n = inject(I18n);
  protected readonly height = HEIGHT;

  protected readonly summary = computed(() =>
    this.points()
      .map(
        ({ takenAt, value }) =>
          `${this.#i18n.formatDate(takenAt)}: ${this.#format(value)} V`,
      )
      .join(', '),
  );

  protected readonly chart = computed(() => {
    const items = this.points();
    const values = items.map(({ value }) => value);
    const min = Math.min(11.5, Math.floor(Math.min(...values) * 2) / 2);
    const max = Math.max(13, Math.ceil(Math.max(...values) * 2) / 2);
    const toY = (volts: number) =>
      TOP + ((max - volts) / (max - min)) * (HEIGHT - TOP - BOTTOM);

    const times = items.map(({ takenAt }) => Date.parse(takenAt));
    const first = Math.min(...times);
    const span = Math.max(...times) - first || 1;
    let lastDate = Number.POSITIVE_INFINITY;
    // From the right, so the newest date is always shown.
    const points = items
      .map((item, index) => ({
        x: 12 + ((times[index]! - first) / span) * 80,
        y: toY(item.value),
        label: this.#format(item.value),
        takenAt: item.takenAt,
      }))
      .toReversed()
      .map(({ takenAt, ...point }) => {
        const hasRoom = lastDate - point.x >= DATE_GAP;
        if (hasRoom) lastDate = point.x;
        return { ...point, date: hasRoom ? this.#i18n.formatDate(takenAt) : undefined };
      })
      .toReversed();

    return {
      points,
      lines: points.slice(1).map((point, index) => ({
        x1: points[index]!.x,
        y1: points[index]!.y,
        x2: point.x,
        y2: point.y,
      })),
      grid: Array.from({ length: (max - min) * 2 + 1 }, (_, index) => {
        const volts = min + index / 2;
        return { volts, y: toY(volts), label: `${this.#format(volts)} V` };
      }),
    };
  });

  #format(volts: number): string {
    return formatReading('voltage', volts, this.#i18n.language());
  }
}
