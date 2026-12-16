import { Component, computed, output, signal } from '@angular/core';
import type { Vehicle } from '@obdeck/contracts';
import { vehicleList } from '../api/lists';
import { injectTranslate } from '../i18n/i18n';
import { Input } from '../ui/input';
import { LoadFailed } from '../ui/load-failed';
import { vehicleName } from './vehicle-name';

const DELAY_MS = 250;

/** Search field for vehicles with the matches below. */
@Component({
  selector: 'app-vehicle-search',
  imports: [Input, LoadFailed],
  host: { class: 'block space-y-4' },
  template: `
    <div class="space-y-1">
      <label for="vehicle-search" class="text-dim">{{ t('workshop.search') }}</label>
      <input
        appInput
        id="vehicle-search"
        type="search"
        autocomplete="off"
        class="min-h-14 text-xl"
        [attr.placeholder]="t('workshop.searchHint')"
        (input)="type($event)"
      />
    </div>
    @if (matches.error()) {
      <app-load-failed (retry)="matches.reload()" />
    } @else if (vehicles(); as vehicles) {
      <ul [attr.aria-label]="t('workshop.vehicles')" class="divide-y divide-line">
        @for (vehicle of vehicles; track vehicle.id) {
          <li>
            <button
              type="button"
              class="flex w-full cursor-pointer flex-wrap items-baseline gap-x-5 rounded-md px-3 py-3 text-left outline-trace hover:bg-control focus-visible:outline-2"
              (click)="picked.emit(vehicle)"
            >
              <span class="text-xl font-semibold">{{ name(vehicle) }}</span>
              <span>{{ vehicle.plate }}</span>
              <span class="ml-auto text-dim">{{ vehicle.customerName }}</span>
            </button>
          </li>
        } @empty {
          <li class="text-dim">{{ t('workshop.noVehicles') }}</li>
        }
      </ul>
    }
  `,
})
export class VehicleSearch {
  readonly picked = output<Vehicle>();

  protected readonly t = injectTranslate();
  protected readonly name = vehicleName;
  /** Follows the input with a delay, so not every letter is a request. */
  readonly #term = signal('');
  #timer: ReturnType<typeof setTimeout> | undefined;

  readonly isSearching = computed(() => this.#term() !== '');
  protected readonly matches = vehicleList(() => {
    const search = this.#term();
    return search === '' ? undefined : { search, limit: 20 };
  });
  protected readonly vehicles = computed(() =>
    this.matches.hasValue() ? this.matches.value().items : undefined,
  );

  protected type(event: Event): void {
    const { value } = event.target as HTMLInputElement;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#term.set(value.trim()), DELAY_MS);
  }
}
