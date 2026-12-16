import { Component, computed, inject } from '@angular/core';
import type { SignalId } from '@obdeck/obd-core';
import { injectTranslate } from '../i18n/i18n';
import { SessionStore } from '../session/session-store';
import { Readings } from './readings';

const ROW: readonly {
  readonly id: SignalId;
  readonly max: number;
  /** Zero is in the middle of the bar. */
  readonly centered?: boolean;
}[] = [
  { id: 'speed', max: 220 },
  { id: 'load', max: 100 },
  { id: 'throttle', max: 100 },
  { id: 'map', max: 120 },
  { id: 'maf', max: 60 },
  { id: 'stft1', max: 25, centered: true },
  { id: 'ltft1', max: 25, centered: true },
];

/** Secondary values. Signals the car does not support are left out. */
@Component({
  selector: 'app-signal-row',
  host: {
    class:
      'grid grid-cols-2 gap-x-5 gap-y-4 empty:hidden lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none',
  },
  template: `
    @for (item of items(); track item.id) {
      <div
        class="min-w-0 border-t border-line pt-2.5"
        [attr.data-testid]="'reading-' + item.id"
        [attr.data-outdated]="item.reading.outdated"
      >
        <p class="text-dim">{{ item.label }}</p>
        <p
          class="reading text-[clamp(1.75rem,2.7vw,2.75rem)]"
          [class.opacity-45]="item.reading.outdated"
        >
          {{ item.reading.text
          }}<span class="ml-[0.25em] text-[0.5em] font-medium text-dim">{{
            item.unit
          }}</span>
        </p>
        <div
          aria-hidden="true"
          class="relative mt-2.5 h-1.5 rounded-full bg-control"
          [class.opacity-45]="item.reading.outdated"
        >
          @if (item.ratio !== undefined) {
            @if (item.centered) {
              <div class="absolute -inset-y-1 left-1/2 w-px bg-dim"></div>
              <div
                class="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full bg-trace transition-[left] duration-150 ease-linear"
                [style.left.%]="item.ratio * 100"
              ></div>
            } @else {
              <div
                class="size-full origin-left rounded-full bg-trace transition-transform duration-150 ease-linear"
                [style.transform]="'scaleX(' + item.ratio + ')'"
              ></div>
            }
          }
        </div>
      </div>
    }
  `,
})
export class SignalRow {
  readonly #store = inject(SessionStore);
  readonly #readings = inject(Readings);
  readonly #t = injectTranslate();

  protected readonly items = computed(() => {
    const { supported } = this.#store.session();
    return ROW.filter(({ id }) => supported.includes(id)).map(
      ({ id, max, centered = false }) => {
        const reading = this.#readings.of(id);
        const { value } = reading;
        return {
          id,
          centered,
          reading,
          label: this.#t(`signals.${id}`),
          unit: this.#t(`units.${id}`),
          ratio:
            value === undefined
              ? undefined
              : Math.min(
                  1,
                  Math.max(0, centered ? (value + max) / (2 * max) : value / max),
                ),
        };
      },
    );
  });
}
