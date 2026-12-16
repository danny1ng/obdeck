import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import type { ReportLanguage, ReportState } from '@obdeck/contracts';
import { Api } from '../api/api';
import { I18n } from '../i18n/i18n';
import { Button } from '../ui/button';
import type { Draft } from './draft';

const POLL_MS = 1_500;
const LANGUAGES: readonly ReportLanguage[] = ['de', 'en', 'ru'];
const DAYS = [7, 30, 365] as const;

/** Creates the PDF report, offers the download and manages the public share link. */
@Component({
  selector: 'app-report-panel',
  imports: [Button],
  host: { class: 'block space-y-4' },
  templateUrl: './report-panel.html',
})
export class ReportPanel implements OnInit {
  readonly inspectionId = input.required<string>();
  /** The report must not be built from older data than the screen shows. */
  readonly draft = input<Draft>();

  readonly #api = inject(Api);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.translate;
  protected readonly languages = LANGUAGES;
  protected readonly days = DAYS;

  protected readonly state = signal<ReportState | undefined>(undefined);
  protected readonly failure = signal(false);
  protected readonly busy = signal(false);
  protected readonly language = signal<ReportLanguage>('de');
  protected readonly chosenDays = signal<(typeof DAYS)[number]>(30);
  /** Only kept in memory right after creation; the server stores a hash. */
  protected readonly link = signal<{ url: string; expiresAt: string } | undefined>(
    undefined,
  );
  protected readonly copied = signal(false);
  #timer: ReturnType<typeof setInterval> | undefined;

  protected readonly isWorking = computed(() => {
    const status = this.state()?.status;
    return status === 'queued' || status === 'running';
  });
  protected readonly canDownload = computed(() => this.state()?.status === 'ready');
  protected readonly pdfUrl = computed(
    () => `/api/inspections/${this.inspectionId()}/report/pdf`,
  );
  protected readonly expiresText = computed(() => {
    const link = this.link();
    return link
      ? this.t('report.expires', { date: this.#i18n.formatDateTime(link.expiresAt) })
      : '';
  });
  protected readonly activeShareText = computed(() => {
    const expiresAt = this.state()?.share?.expiresAt;
    return expiresAt
      ? this.t('report.expires', { date: this.#i18n.formatDateTime(expiresAt) })
      : '';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.#timer));
  }

  ngOnInit(): void {
    void this.refresh();
  }

  protected async refresh(): Promise<void> {
    try {
      this.state.set(await this.#api.reportState(this.inspectionId()));
    } catch {
      this.failure.set(true);
    }
  }

  protected async create(): Promise<void> {
    this.busy.set(true);
    this.failure.set(false);
    try {
      await this.#saveDraft();
      this.state.set(await this.#api.createReport(this.inspectionId(), this.language()));
      this.#poll();
    } catch {
      this.failure.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  protected async share(): Promise<void> {
    this.busy.set(true);
    this.failure.set(false);
    this.copied.set(false);
    try {
      const link = await this.#api.createShare(this.inspectionId(), this.chosenDays());
      this.link.set(link);
      await this.refresh();
    } catch {
      this.failure.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  protected async revoke(): Promise<void> {
    this.busy.set(true);
    this.failure.set(false);
    try {
      await this.#api.revokeShare(this.inspectionId());
      this.link.set(undefined);
      await this.refresh();
    } catch {
      this.failure.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  protected async copy(): Promise<void> {
    const link = this.link();
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      this.copied.set(true);
    } catch {
      // Copying may be refused; the link stays selectable in the field.
    }
  }

  protected setLanguage(event: Event): void {
    this.language.set((event.target as HTMLSelectElement).value as ReportLanguage);
  }

  protected setDays(event: Event): void {
    this.chosenDays.set(
      Number((event.target as HTMLSelectElement).value) as (typeof DAYS)[number],
    );
  }

  async #saveDraft(): Promise<void> {
    const draft = this.draft();
    if (!draft || draft.status() === 'saved') return;
    draft.flush();
    for (let wait = 0; wait < 50 && draft.status() !== 'saved'; wait += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  #poll(): void {
    clearInterval(this.#timer);
    this.#timer = setInterval(() => {
      void (async () => {
        await this.refresh();
        if (!this.isWorking()) clearInterval(this.#timer);
      })();
    }, POLL_MS);
  }
}
