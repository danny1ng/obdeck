import { Component, computed, input } from '@angular/core';
import type { ShownReading } from './readings';

const START = -125;
const SWEEP = 250;
const ZONE_COLORS = { ok: 'stroke-ok', bad: 'stroke-bad' } as const;

export interface DialScale {
  readonly min: number;
  readonly max: number;
  readonly major: number;
  readonly minor: number;
  /** Printed numbers are divided by this, for example 1000 for rpm. */
  readonly divisor?: number;
  readonly zones: readonly {
    readonly from: number;
    readonly to: number;
    readonly kind: keyof typeof ZONE_COLORS;
  }[];
}

function polar(radius: number, degrees: number) {
  const radians = ((degrees - 90) * Math.PI) / 180;
  return { x: radius * Math.cos(radians), y: radius * Math.sin(radians) };
}

function arc(radius: number, from: number, to: number): string {
  const start = polar(radius, from);
  const end = polar(radius, to);
  const large = to - from > 180 ? 1 : 0;
  return `M${start.x} ${start.y}A${radius} ${radius} 0 ${large} 1 ${end.x} ${end.y}`;
}

function drawFace({ min, max, major, minor, divisor = 1, zones }: DialScale) {
  const angle = (value: number) => START + ((value - min) / (max - min)) * SWEEP;
  return {
    rim: arc(186, START, START + SWEEP),
    zones: zones.map(({ from, to, kind }) => ({
      path: arc(186, angle(from), angle(to)),
      color: ZONE_COLORS[kind],
    })),
    ticks: Array.from({ length: Math.round((max - min) / minor) + 1 }, (_, index) => {
      const value = min + index * minor;
      const isMajor = Math.abs((value - min) % major) < 1e-6;
      return {
        isMajor,
        outer: polar(178, angle(value)),
        inner: polar(isMajor ? 156 : 168, angle(value)),
        label: polar(134, angle(value)),
        text: value / divisor,
      };
    }),
  };
}

/** A round gauge. Content is shown below the unit. */
@Component({
  selector: 'app-dial',
  host: {
    class: 'relative grid h-full place-items-center',
    '[attr.data-testid]': '"reading-" + name()',
    '[attr.data-outdated]': 'reading().outdated',
  },
  template: `
    <svg
      viewBox="-200 -200 400 330"
      aria-hidden="true"
      class="size-full max-h-[60vh]"
      [class.opacity-45]="reading().outdated"
    >
      <path [attr.d]="face().rim" class="fill-none stroke-[#50616c] stroke-2" />
      @for (zone of face().zones; track $index) {
        <path [attr.d]="zone.path" class="fill-none stroke-8" [class]="zone.color" />
      }
      @for (tick of face().ticks; track $index) {
        <line
          [attr.x1]="tick.outer.x"
          [attr.y1]="tick.outer.y"
          [attr.x2]="tick.inner.x"
          [attr.y2]="tick.inner.y"
          [class]="tick.isMajor ? 'stroke-ink stroke-3' : 'stroke-[#71838e] stroke-[1.5]'"
        />
        @if (tick.isMajor) {
          <text
            [attr.x]="tick.label.x"
            [attr.y]="tick.label.y + 8"
            text-anchor="middle"
            class="fill-ink text-[23px] font-semibold max-lg:hidden"
          >
            {{ tick.text }}
          </text>
        }
      }
      @if (needle(); as transform) {
        <path
          d="M-5 -112L5 -112L2 -178L-2 -178Z"
          class="fill-needle transition-transform duration-150 ease-linear"
          [style.transform]="transform"
        />
      }
    </svg>
    <div
      class="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-[38%] flex-col items-center text-center"
    >
      <p class="text-dim lg:text-xl">{{ label() }}</p>
      <p
        class="reading text-[clamp(2.25rem,6vw,6.5rem)]"
        [class.opacity-45]="reading().outdated"
      >
        {{ reading().text }}
      </p>
      <p class="text-dim lg:text-xl">{{ unit() }}</p>
      <div class="absolute top-full pt-2 leading-tight lg:pt-4"><ng-content /></div>
    </div>
  `,
})
export class Dial {
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly unit = input.required<string>();
  readonly reading = input.required<ShownReading>();
  readonly scale = input.required<DialScale>();

  protected readonly face = computed(() => drawFace(this.scale()));
  protected readonly needle = computed(() => {
    const { value } = this.reading();
    if (value === undefined) return undefined;
    const { min, max } = this.scale();
    const ratio = Math.min(1, Math.max(0, (value - min) / (max - min)));
    return `rotate(${START + ratio * SWEEP}deg)`;
  });
}
