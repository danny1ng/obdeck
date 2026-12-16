import { computed, inject, Service } from '@angular/core';
import { isStale, type ReadingId } from '@obdeck/obd-core';
import { I18n } from '../i18n/i18n';
import { engineState } from '../session/battery';
import { SessionStore } from '../session/session-store';
import { formatReading } from './format';
import { alternatorVerdict, coolantVerdict } from './verdict';

export interface ShownReading {
  readonly value: number | undefined;
  readonly text: string;
  /** The value no longer reflects the car and must not look live. */
  readonly outdated: boolean;
}

const NO_READING: ShownReading = { value: undefined, text: '–', outdated: false };

/** The current readings as the dashboard shows them. */
@Service()
export class Readings {
  readonly #store = inject(SessionStore);
  readonly #i18n = inject(I18n);

  /** Reads signals, so call it from a template or a computed value. */
  of(id: ReadingId): ShownReading {
    const { status, readings } = this.#store.session();
    const reading = readings[id];
    // Without ignition only the voltage is still being read.
    if (!reading || (status === 'no-vehicle' && id !== 'voltage')) return NO_READING;
    return {
      value: reading.value,
      text: formatReading(id, reading.value, this.#i18n.language()),
      outdated: status === 'disconnected' || isStale(id, reading, this.#store.now()),
    };
  }

  /** The system voltage, shown as the alternator's only while the engine runs. */
  readonly alternator = computed(() =>
    engineState(this.#store.session()) === 'running' ? this.of('voltage') : NO_READING,
  );

  /** The voltage measured with the engine off, kept after the engine starts. */
  readonly battery = computed((): ShownReading => {
    const { resting } = this.#store.battery();
    if (!resting) return NO_READING;
    return {
      value: resting.value,
      text: formatReading('voltage', resting.value, this.#i18n.language()),
      outdated: this.#store.session().status === 'disconnected',
    };
  });

  readonly batteryNote = computed(() => {
    const { resting, offSince } = this.#store.battery();
    if (!resting) return 'needsEngineOff';
    return offSince === undefined ? 'measuredBefore' : 'measuredNow';
  });

  readonly alternatorVerdict = computed(() => ({
    verdict: alternatorVerdict(this.#store.session()),
    outdated: this.of('voltage').outdated,
  }));

  readonly coolantVerdict = computed(() => {
    const { value, outdated } = this.of('coolant');
    return { verdict: value === undefined ? undefined : coolantVerdict(value), outdated };
  });
}
