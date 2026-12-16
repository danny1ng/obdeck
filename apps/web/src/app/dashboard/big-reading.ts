import { Component, computed, inject, input } from '@angular/core';
import type { SignalId } from '@obdeck/obd-core';
import { injectTranslate } from '../i18n/i18n';
import { Readings } from './readings';
import { VerdictLabel } from './verdict-label';

/** A large number with its name, unit and rating. */
@Component({
  selector: 'app-big-reading',
  imports: [VerdictLabel],
  host: {
    class: 'block',
    '[attr.data-testid]': '"reading-" + name()',
    '[attr.data-outdated]': 'reading().outdated',
  },
  template: `
    <p class="text-dim lg:text-xl">{{ label() }}</p>
    <p class="reading" [class]="size()" [class.opacity-45]="reading().outdated">
      {{ reading().text
      }}<span class="ml-[0.25em] text-[0.36em] font-medium text-dim">{{ unit() }}</span>
    </p>
    @if (name() === 'battery') {
      <p class="max-w-[24ch] lg:text-xl">{{ batteryNote() }}</p>
    }
    @if (rating(); as rating) {
      @if (rating.verdict; as verdict) {
        <app-verdict-label
          class="w-max lg:text-xl"
          [verdict]="verdict"
          [outdated]="rating.outdated"
        />
      }
    }
  `,
})
export class BigReading {
  readonly name = input.required<SignalId | 'alternator' | 'battery'>();
  /** Class for the font size of the number. */
  readonly size = input.required<string>();

  readonly #readings = inject(Readings);
  readonly #t = injectTranslate();

  protected readonly label = computed(() => {
    const name = this.name();
    return name === 'alternator' || name === 'battery'
      ? this.#t(`power.${name}`)
      : this.#t(`signals.${name}`);
  });

  protected readonly unit = computed(() => {
    const name = this.name();
    return this.#t(
      `units.${name === 'alternator' || name === 'battery' ? 'voltage' : name}`,
    );
  });

  protected readonly reading = computed(() => {
    const name = this.name();
    if (name === 'alternator') return this.#readings.alternator();
    if (name === 'battery') return this.#readings.battery();
    return this.#readings.of(name);
  });

  protected readonly batteryNote = computed(() =>
    this.#t(
      this.reading().outdated
        ? 'verdict.outdated'
        : `power.${this.#readings.batteryNote()}`,
    ),
  );

  protected readonly rating = computed(() => {
    if (this.name() === 'alternator') return this.#readings.alternatorVerdict();
    if (this.name() === 'coolant') return this.#readings.coolantVerdict();
    return undefined;
  });
}
