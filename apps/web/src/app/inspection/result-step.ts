import { Component, computed, inject, input } from '@angular/core';
import type { Measurement } from '@obdeck/contracts';
import { chargingVerdict, coolantVerdict, type Verdict } from '../dashboard/verdict';
import { VerdictLabel } from '../dashboard/verdict-label';
import { I18n } from '../i18n/i18n';
import { Input } from '../ui/input';
import { ReportPanel } from './report-panel';
import type { CheckRating } from './battery-check';
import { crankingRating, loadedRating, restRating } from './battery-check';
import type { Draft } from './draft';
import { measurementText } from './measurement-text';

const VOLTAGE_LABELS = new Set(['battery', 'alternator', 'cranking', 'alternatorLoaded']);

const toVerdict = (rating: CheckRating): Verdict | undefined =>
  rating === 'unknown'
    ? undefined
    : {
        kind: rating === 'good' ? 'ok' : rating === 'weak' ? 'warn' : 'bad',
        label:
          rating === 'good' ? 'checkGood' : rating === 'weak' ? 'checkWeak' : 'checkBad',
      };

const verdictOf = ({ signal, value }: Measurement): Verdict | undefined => {
  if (signal === 'alternator') return chargingVerdict(value);
  if (signal === 'coolant') return coolantVerdict(value);
  if (signal === 'battery') return toVerdict(restRating(value));
  if (signal === 'cranking') return toVerdict(crankingRating(value));
  if (signal === 'alternatorLoaded') return toVerdict(loadedRating(value));
  return undefined;
};

/** Saved readings and what follows from them. */
@Component({
  selector: 'app-result-step',
  imports: [Input, ReportPanel, VerdictLabel],
  host: { class: 'mx-auto block w-full max-w-5xl space-y-10 px-4 py-8 lg:px-8' },
  template: `
    <section class="space-y-3">
      <h2 class="text-2xl font-semibold">{{ t('inspection.readings') }}</h2>
      @if (rows().length > 0) {
        <table class="w-full text-left">
          <thead class="text-dim">
            <tr class="border-b border-line">
              <th scope="col" class="py-2 pr-4 font-medium">
                {{ t('inspection.signal') }}
              </th>
              <th scope="col" class="py-2 pr-4 font-medium">
                {{ t('inspection.value') }}
              </th>
              <th scope="col" class="py-2 pr-4 max-sm:pr-0 font-medium">
                {{ t('inspection.rating') }}
              </th>
              <th scope="col" class="py-2 font-medium max-sm:hidden">
                {{ t('inspection.takenAt') }}
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            @for (row of rows(); track row.signal) {
              <tr>
                <th scope="row" class="py-2.5 pr-4 font-medium">{{ row.label }}</th>
                <td class="py-2.5 pr-4 text-xl font-semibold whitespace-nowrap">
                  {{ row.text }}
                </td>
                <td class="py-2.5 pr-4 max-sm:pr-0">
                  @if (row.verdict; as verdict) {
                    <app-verdict-label [verdict]="verdict" />
                  }
                </td>
                <td class="py-2.5 text-dim max-sm:hidden">
                  {{ row.takenAt }}
                  @if (row.isSimulated) {
                    · {{ t('inspection.simulated') }}
                  }
                  @if (row.isImported) {
                    · {{ t('import.imported') }}
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
        @if (hasSimulated()) {
          <p class="text-dim sm:hidden">{{ t('vehicle.simulated') }}</p>
        }
      } @else {
        <p class="text-dim">{{ t('inspection.noReadings') }}</p>
      }
    </section>
    <div class="space-y-1">
      <label for="conclusion" class="text-2xl font-semibold">
        {{ t('inspection.conclusion') }}
      </label>
      <textarea
        appInput
        id="conclusion"
        rows="6"
        maxlength="10000"
        class="text-xl"
        [value]="draft().content().conclusion ?? ''"
        [readOnly]="readOnly()"
        (input)="setConclusion($event)"
      ></textarea>
    </div>
    <app-report-panel [inspectionId]="inspectionId()" [draft]="draft()" />
  `,
})
export class ResultStep {
  readonly draft = input.required<Draft>();
  readonly inspectionId = input.required<string>();

  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.translate;
  protected readonly readOnly = computed(
    () => this.draft().content().status === 'completed',
  );
  protected readonly rows = computed(() =>
    this.draft()
      .content()
      .measurements.map((item) => ({
        signal: item.signal,
        label: VOLTAGE_LABELS.has(item.signal)
          ? this.t(
              `power.${item.signal as 'battery' | 'alternator' | 'cranking' | 'alternatorLoaded'}`,
            )
          : this.t(
              `signals.${item.signal as Exclude<typeof item.signal, 'battery' | 'alternator' | 'cranking' | 'alternatorLoaded'>}`,
            ),
        text: measurementText(item, this.#i18n),
        verdict: verdictOf(item),
        takenAt: this.#i18n.formatDateTime(item.takenAt),
        isSimulated: item.source === 'emulator',
        isImported: item.source === 'imported',
      })),
  );
  protected readonly hasSimulated = computed(() =>
    this.rows().some(({ isSimulated }) => isSimulated),
  );

  protected setConclusion(event: Event): void {
    const { value } = event.target as HTMLTextAreaElement;
    this.draft().change({ conclusion: value === '' ? null : value });
  }
}
