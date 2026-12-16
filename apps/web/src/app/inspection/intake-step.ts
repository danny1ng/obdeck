import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { inspectionContent, type Vehicle } from '@obdeck/contracts';
import { RouterLink } from '@angular/router';
import { I18n } from '../i18n/i18n';
import { Input } from '../ui/input';
import type { Draft } from './draft';

/** People write 125.840, 125 840 or 125,840. */
const SEPARATORS = /[\s.,]/g;

/** What the customer says and what the odometer shows. */
@Component({
  selector: 'app-intake-step',
  imports: [Input, RouterLink],
  host: { class: 'mx-auto block w-full max-w-3xl space-y-8 px-4 py-8 lg:px-8' },
  template: `
    @if (vehicle(); as vehicle) {
      <div class="flex flex-wrap items-end gap-x-10 gap-y-3">
        <dl class="flex flex-wrap gap-x-10 gap-y-3">
          <div>
            <dt class="text-dim">{{ t('customer.title') }}</dt>
            <dd class="text-xl">{{ vehicle.customerName }}</dd>
          </div>
          @for (fact of facts(); track fact.label) {
            <div>
              <dt class="text-dim">{{ fact.label }}</dt>
              <dd class="text-xl">{{ fact.value }}</dd>
            </div>
          }
        </dl>
        <a
          [routerLink]="['/workshop/vehicles', vehicle.id]"
          class="underline underline-offset-4 hover:text-ink"
        >
          {{ t('vehicle.title') }}
        </a>
      </div>
    }
    <div class="space-y-1">
      <label for="mileage" class="text-dim">{{ t('inspection.mileage') }}</label>
      <input
        appInput
        id="mileage"
        inputmode="numeric"
        autocomplete="off"
        class="max-w-60 text-xl"
        [value]="mileage()"
        [readOnly]="readOnly()"
        [attr.aria-invalid]="isMileageValid() ? null : true"
        [attr.aria-describedby]="isMileageValid() ? null : 'mileage-error'"
        (input)="setMileage($event)"
      />
      @if (!isMileageValid()) {
        <p id="mileage-error">{{ t('fieldErrors.mileage') }}</p>
      }
    </div>
    <div class="space-y-1">
      <label for="complaint" class="text-dim">{{ t('inspection.complaint') }}</label>
      <textarea
        appInput
        id="complaint"
        rows="6"
        maxlength="5000"
        class="text-xl"
        [attr.placeholder]="t('inspection.complaintHint')"
        [value]="draft().content().complaint ?? ''"
        [readOnly]="readOnly()"
        (input)="setComplaint($event)"
      ></textarea>
    </div>
  `,
})
export class IntakeStep {
  readonly draft = input.required<Draft>();
  readonly vehicle = input<Vehicle>();

  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.translate;
  protected readonly readOnly = computed(
    () => this.draft().content().status === 'completed',
  );
  protected readonly facts = computed(() => {
    const vehicle = this.vehicle();
    if (!vehicle) return [];
    return (['engine', 'year', 'vin'] as const)
      .map((key) => ({ label: this.t(`vehicle.${key}`), value: vehicle[key] }))
      .filter(({ value }) => value !== null);
  });

  readonly #storedMileage = computed(() => this.draft().content().mileageKm);
  /** What is in the field. It may be invalid, then the draft keeps the last valid value. */
  protected readonly mileage = linkedSignal(
    () => this.#storedMileage()?.toString() ?? '',
  );
  readonly #parsedMileage = computed(() => {
    const digits = this.mileage().replace(SEPARATORS, '');
    return inspectionContent.shape.mileageKm.safeParse(
      digits === '' ? null : Number(digits),
    );
  });
  protected readonly isMileageValid = computed(() => this.#parsedMileage().success);

  protected setMileage(event: Event): void {
    this.mileage.set((event.target as HTMLInputElement).value);
    const { success, data } = this.#parsedMileage();
    if (success && data !== this.#storedMileage())
      this.draft().change({ mileageKm: data });
  }

  protected setComplaint(event: Event): void {
    const { value } = event.target as HTMLTextAreaElement;
    this.draft().change({ complaint: value === '' ? null : value });
  }
}
