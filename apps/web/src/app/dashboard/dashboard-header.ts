import {
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate } from '../i18n/i18n';
import { SessionStore } from '../session/session-store';
import { Button } from '../ui/button';

export type DashboardView = 'gauges' | 'charts';

const STATUS_MARKS = {
  idle: 'bg-dim',
  connecting: 'bg-dim',
  live: 'bg-ok',
  'no-vehicle': 'bg-warn',
  disconnected: 'bg-bad',
} as const;

@Component({
  selector: 'header[appDashboardHeader], div[appDashboardHeader]',
  imports: [Button, RouterLink],
  host: {
    class: 'flex flex-wrap items-center gap-x-5 gap-y-2 text-lg',
    '(window:keydown)': 'handleKey($event)',
    '(document:fullscreenchange)': 'updateFullscreen()',
  },
  template: `
    @if (!embedded()) {
      <p class="text-2xl font-bold">OBDeck</p>
    }
    <p class="text-dim lg:max-[1400px]:hidden">
      {{ isDemo() ? t('dashboard.demoCar') : store.session().adapter }}
    </p>
    @if (isDemo()) {
      <fieldset class="flex items-center gap-1">
        <legend class="sr-only">{{ t('dashboard.demoControls') }}</legend>
        <span class="mr-2 rounded bg-warn px-2.5 font-bold text-[#14100a]">DEMO</span>
        <button
          type="button"
          appButton="quiet"
          [attr.aria-pressed]="store.ignition()"
          [disabled]="isLost()"
          (click)="store.setIgnition(!store.ignition())"
        >
          {{ t('dashboard.ignition') }}
        </button>
        <button
          type="button"
          appButton="quiet"
          [disabled]="isLost()"
          (click)="store.unplug()"
        >
          {{ t('dashboard.unplug') }}
        </button>
      </fieldset>
    }
    <output class="ml-auto flex items-center gap-2.5">
      <span aria-hidden="true" class="size-3 rounded-full" [class]="mark()"></span>
      {{ status() }}
    </output>
    <fieldset class="flex gap-1">
      <legend class="sr-only">{{ t('dashboard.view') }}</legend>
      @for (item of views; track item) {
        <button
          type="button"
          appButton="quiet"
          [attr.aria-pressed]="view() === item"
          aria-keyshortcuts="V"
          (click)="view.set(item)"
        >
          {{ t(item === 'gauges' ? 'dashboard.gauges' : 'dashboard.charts') }}
        </button>
      }
    </fieldset>
    <button
      type="button"
      appButton="quiet"
      aria-keyshortcuts="F"
      (click)="toggleFullscreen()"
    >
      {{ t(isFullscreen() ? 'dashboard.exitFullscreen' : 'dashboard.fullscreen') }}
    </button>
    @if (embedded()) {
      <button type="button" appButton="quiet" (click)="store.leave()">
        {{ t('inspection.disconnect') }}
      </button>
    } @else {
      <a routerLink="/" appButton="quiet">{{ t('dashboard.leave') }}</a>
    }
  `,
})
export class DashboardHeader {
  readonly view = model.required<DashboardView>();
  /** Part of another page, which has its own title and way out. */
  readonly embedded = input(false, { transform: booleanAttribute });

  protected readonly store = inject(SessionStore);
  protected readonly t = injectTranslate();
  protected readonly views: readonly DashboardView[] = ['gauges', 'charts'];
  protected readonly isDemo = computed(() => this.store.mode() === 'demo');
  protected readonly isLost = computed(
    () => this.store.session().status === 'disconnected',
  );
  protected readonly mark = computed(() => STATUS_MARKS[this.store.session().status]);
  protected readonly status = computed(() =>
    this.t(`status.${this.store.session().status}`),
  );
  protected readonly isFullscreen = signal(document.fullscreenElement !== null);

  protected updateFullscreen(): void {
    this.isFullscreen.set(document.fullscreenElement !== null);
  }

  protected toggleFullscreen(): void {
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();
    // The browser may refuse, for example inside an iframe. The page works either way.
    change.catch(() => undefined);
  }

  protected handleKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (event.code === 'KeyF') this.toggleFullscreen();
    if (event.code === 'KeyV') {
      this.view.update((view) => (view === 'gauges' ? 'charts' : 'gauges'));
    }
  }
}
