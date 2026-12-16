import { booleanAttribute, Component, inject, input, signal } from '@angular/core';
import { injectTranslate } from '../i18n/i18n';
import { BigReading } from './big-reading';
import { DashboardHeader, type DashboardView } from './dashboard-header';
import { Dial, type DialScale } from './dial';
import { Notice } from './notice';
import { Readings } from './readings';
import { SignalRow } from './signal-row';
import { Traces } from './traces';
import { CHARGING_RANGE } from './verdict';
import { VerdictLabel } from './verdict-label';

const RPM_SCALE: DialScale = {
  min: 0,
  max: 7_000,
  major: 1_000,
  minor: 250,
  divisor: 1_000,
  zones: [{ from: 6_000, to: 7_000, kind: 'bad' }],
};

const VOLTAGE_SCALE: DialScale = {
  min: 8,
  max: 16,
  major: 1,
  minor: 0.25,
  zones: [
    { ...CHARGING_RANGE, kind: 'ok' },
    { from: 14.85, to: 16, kind: 'bad' },
  ],
};

@Component({
  selector: 'app-dashboard',
  imports: [BigReading, DashboardHeader, Dial, Notice, SignalRow, Traces, VerdictLabel],
  host: { class: 'flex flex-col gap-4 px-4 pt-4 pb-7 lg:px-8' },
  template: `
    @if (embedded()) {
      <div appDashboardHeader embedded [(view)]="view"></div>
    } @else {
      <header appDashboardHeader [(view)]="view"></header>
    }
    <app-notice />
    <div class="flex flex-1 flex-col gap-5" [attr.role]="embedded() ? null : 'main'">
      @if (!embedded()) {
        <h1 class="sr-only">OBDeck</h1>
      }
      @if (view() === 'gauges') {
        <div
          class="grid min-h-0 flex-1 grid-cols-2 items-center gap-x-9 gap-y-6 lg:grid-cols-[1fr_minmax(15rem,0.55fr)_1fr]"
        >
          <app-dial
            name="rpm"
            [label]="t('signals.rpm')"
            [unit]="t('units.rpm')"
            [reading]="readings.of('rpm')"
            [scale]="rpmScale"
          />
          <div
            class="order-last col-span-2 grid grid-cols-2 gap-8 lg:order-none lg:col-span-1 lg:grid-cols-1"
          >
            <app-big-reading name="battery" size="text-[clamp(3rem,5.4vw,6rem)]" />
            <app-big-reading name="coolant" size="text-[clamp(3rem,5.4vw,6rem)]" />
          </div>
          <app-dial
            name="alternator"
            [label]="t('power.alternator')"
            [unit]="t('units.voltage')"
            [reading]="readings.alternator()"
            [scale]="voltageScale"
          >
            @if (readings.alternatorVerdict(); as rating) {
              @if (rating.verdict; as verdict) {
                <app-verdict-label
                  class="w-max lg:text-xl"
                  [verdict]="verdict"
                  [outdated]="rating.outdated"
                />
              }
            }
          </app-dial>
        </div>
      } @else {
        <div
          class="grid min-h-0 flex-1 gap-x-9 gap-y-6 lg:grid-cols-[minmax(16rem,0.45fr)_1fr]"
        >
          <div class="grid grid-cols-2 content-evenly gap-4 lg:grid-cols-1">
            @for (name of chartReadings; track name) {
              <app-big-reading
                [name]="name"
                size="text-[clamp(2.5rem,min(5vw,7vh),5.5rem)]"
              />
            }
          </div>
          <app-traces />
        </div>
      }
      <app-signal-row />
    </div>
  `,
})
export class Dashboard {
  /** Shown inside another page instead of filling the screen. */
  readonly embedded = input(false, { transform: booleanAttribute });

  protected readonly readings = inject(Readings);
  protected readonly t = injectTranslate();
  protected readonly view = signal<DashboardView>('gauges');
  protected readonly rpmScale = RPM_SCALE;
  protected readonly voltageScale = VOLTAGE_SCALE;
  protected readonly chartReadings = ['rpm', 'alternator', 'battery', 'coolant'] as const;
}
