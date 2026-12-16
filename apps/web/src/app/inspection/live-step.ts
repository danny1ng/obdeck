import { Component, computed, inject } from '@angular/core';
import { AccountStore } from '../api/account-store';
import { isWebBluetoothAvailable } from '../bluetooth/web-bluetooth-transport';
import { Dashboard } from '../dashboard/dashboard';
import { injectTranslate } from '../i18n/i18n';
import { SessionStore } from '../session/session-store';
import { Button } from '../ui/button';

/** The dashboard, or the choice of what to connect to. */
@Component({
  selector: 'app-live-step',
  imports: [Button, Dashboard],
  host: { class: 'flex min-h-0 flex-1 flex-col' },
  template: `
    @if (isConnected()) {
      <app-dashboard embedded class="min-h-0 flex-1" />
    } @else {
      <div class="mx-auto grid w-full max-w-3xl flex-1 content-center gap-8 px-4 py-8">
        <div class="space-y-3">
          <button
            type="button"
            appButton="primary"
            class="min-h-14 w-full text-xl"
            [disabled]="!bluetooth || isConnecting()"
            (click)="store.connectAdapter()"
          >
            {{ t(isConnecting() ? 'start.connecting' : 'start.connect') }}
          </button>
          <p class="text-dim">
            {{ t(bluetooth ? 'start.connectHint' : 'start.unsupported') }}
          </p>
        </div>
        @if (account.isDemo()) {
          <div class="space-y-3">
            <button
              type="button"
              appButton
              class="min-h-14 w-full text-xl"
              [disabled]="isConnecting()"
              (click)="store.startDemo()"
            >
              {{ t('inspection.useEmulator') }}
            </button>
            <p class="text-dim">{{ t('inspection.emulatorHint') }}</p>
          </div>
        }
        @if (error(); as error) {
          <p role="alert" class="rounded-md border border-bad p-4">{{ error }}</p>
        }
      </div>
    }
  `,
})
export class LiveStep {
  protected readonly store = inject(SessionStore);
  protected readonly account = inject(AccountStore);
  protected readonly t = injectTranslate();
  protected readonly bluetooth = isWebBluetoothAvailable();

  protected readonly isConnecting = computed(
    () => this.store.mode() === 'adapter' && this.store.session().status === 'connecting',
  );
  protected readonly isConnected = computed(
    () => this.store.mode() !== undefined && !this.isConnecting(),
  );
  protected readonly error = computed(() => {
    const error = this.store.error();
    return error && this.t(`errors.${error}`);
  });
}
