import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AccountStore } from '../api/account-store';
import { inspectionList } from '../api/lists';
import { I18n } from '../i18n/i18n';
import { Button } from '../ui/button';
import { LoadFailed } from '../ui/load-failed';
import { InspectionState } from './inspection-state';
import { vehicleName } from './vehicle-name';
import { VehicleSearch } from './vehicle-search';
import { WorkshopHeader } from './workshop-header';

@Component({
  selector: 'app-overview',
  imports: [
    Button,
    InspectionState,
    LoadFailed,
    RouterLink,
    VehicleSearch,
    WorkshopHeader,
  ],
  template: `
    <header appWorkshopHeader></header>
    <main class="mx-auto max-w-5xl space-y-10 px-4 py-8 lg:px-8">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <h1 class="text-4xl font-bold">{{ t('workshop.title') }}</h1>
        <a
          routerLink="/workshop/new"
          appButton="primary"
          class="min-h-14 w-full text-xl sm:w-auto sm:px-8"
        >
          {{ t('workshop.newInspection') }}
        </a>
        <a routerLink="/workshop/import" appButton class="min-h-14">
          {{ t('import.open') }}
        </a>
      </div>
      @if (store.isDemo()) {
        <p class="text-dim">{{ t('workshop.demoNote') }}</p>
      }

      <app-vehicle-search
        #search
        (picked)="router.navigate(['/workshop/vehicles', $event.id])"
      />

      @if (!search.isSearching()) {
        <section class="space-y-3">
          <h2 class="text-2xl font-semibold">{{ t('workshop.recent') }}</h2>
          @if (recent.error()) {
            <app-load-failed (retry)="recent.reload()" />
          } @else if (items(); as items) {
            <ul class="divide-y divide-line">
              @for (item of items; track item.id) {
                <li>
                  <a
                    [routerLink]="['/workshop/inspections', item.id, 'intake']"
                    class="grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 rounded-md px-3 py-3 outline-trace hover:bg-control focus-visible:outline-2 md:grid-cols-[2fr_1fr_1fr_11rem]"
                  >
                    <span class="text-xl font-semibold">
                      {{ name(item.vehicle) }}
                      <span class="ml-2 text-base font-medium">
                        {{ item.vehicle.plate }}
                      </span>
                    </span>
                    <span class="max-md:order-last">{{ item.customerName }}</span>
                    <span class="text-dim max-md:text-right">
                      {{ i18n.formatDate(item.startedAt) }}
                    </span>
                    <app-inspection-state
                      class="max-md:justify-self-end"
                      [status]="item.status"
                    />
                  </a>
                </li>
              } @empty {
                <li class="text-dim">{{ t('workshop.none') }}</li>
              }
            </ul>
          }
        </section>
      }
    </main>
  `,
})
export class Overview {
  protected readonly store = inject(AccountStore);
  protected readonly router = inject(Router);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.translate;
  protected readonly name = vehicleName;
  protected readonly recent = inspectionList(() => ({ limit: 20 }));
  protected readonly items = computed(() =>
    this.recent.hasValue() ? this.recent.value().items : undefined,
  );
}
