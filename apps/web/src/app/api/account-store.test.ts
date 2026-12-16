import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Account, Inspection } from '@obdeck/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Drafts } from '../inspection/drafts';
import { AccountStore } from './account-store';
import { detectSessionEnd } from './session-end';

const accountOf = (id: string): Account => ({
  workshop: { id, name: 'Test', expiresAt: null },
  user: { email: 'me@example.com' },
});
const MINE = accountOf('019b0000-0000-7000-8000-000000000001');
const OTHER = accountOf('019b0000-0000-7000-8000-000000000002');

const INSPECTION: Inspection = {
  id: '019b0000-0000-7000-8000-000000000003',
  vehicleId: '019b0000-0000-7000-8000-000000000004',
  status: 'draft',
  startedAt: '2026-12-16T10:00:00.000Z',
  mileageKm: null,
  complaint: null,
  conclusion: null,
  measurements: [],
  diagnosis: null,
  revision: 1,
  updatedAt: '2026-12-16T10:00:00.000Z',
};

describe('AccountStore', () => {
  let http: HttpTestingController;
  let store: AccountStore;

  const setUp = () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([detectSessionEnd])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(AccountStore);
  };

  beforeEach(() => {
    localStorage.clear();
    setUp();
  });

  const tick = async () => {
    await vi.advanceTimersByTimeAsync(0).catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  const login = async (account: Account) => {
    const done = store.login({ email: 'me@example.com', password: 'x' });
    http.expectOne('/api/auth/login').flush(account);
    await done;
  };

  /** Opens an inspection, changes it and lets the session end while it is saved. */
  const loseSession = async () => {
    const drafts = TestBed.inject(Drafts);
    const opened = drafts.open(INSPECTION.id);
    await tick();
    http.expectOne(`/api/inspections/${INSPECTION.id}`).flush(INSPECTION);
    const draft = await opened;
    draft.change({ mileageKm: 5 });
    draft.flush();
    await tick();
    http
      .expectOne({ method: 'PUT' })
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    await tick();
    return drafts;
  };

  it('keeps unsaved changes for the same workshop', async () => {
    await login(MINE);
    const drafts = await loseSession();
    expect(store.status()).toBe('signedOut');
    expect(drafts.hasUnsaved).toBe(true);

    await login(MINE);
    const draft = await drafts.open(INSPECTION.id);
    await tick();
    expect(draft.content().mileageKm).toBe(5);
    expect(http.expectOne({ method: 'PUT' }).request.body).toMatchObject({
      mileageKm: 5,
    });
  });

  it('never carries changes over to another workshop', async () => {
    await login(MINE);
    const drafts = await loseSession();
    await login(OTHER);
    expect(drafts.hasUnsaved).toBe(false);
  });

  it('tells a missing session from a missing server', async () => {
    let done = store.load();
    http
      .expectOne('/api/auth/me')
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    await done;
    expect(store.status()).toBe('signedOut');

    done = store.load();
    http.expectOne('/api/auth/me').error(new ProgressEvent('error'));
    await done;
    expect(store.status()).toBe('unreachable');
  });

  it('stays signed in from memory when the server cannot be reached', async () => {
    await login(MINE);
    TestBed.resetTestingModule();
    setUp();
    const done = store.load();
    http.expectOne('/api/auth/me').error(new ProgressEvent('error'));
    await done;
    expect(store.status()).toBe('signedIn');
    expect(store.account()?.workshop.id).toBe(MINE.workshop.id);
  });

  it('forgets local data when another workshop signs in', async () => {
    await login(MINE);
    expect(localStorage.getItem('obdeck.scope')).toBe(MINE.workshop.id);
    const drafts = TestBed.inject(Drafts);
    const opened = drafts.open(INSPECTION.id);
    await tick();
    http.expectOne(`/api/inspections/${INSPECTION.id}`).flush(INSPECTION);
    const draft = await opened;
    draft.change({ mileageKm: 7 });
    draft.flush();
    await tick();
    http.expectOne({ method: 'PUT' }).flush({ ...INSPECTION, mileageKm: 7, revision: 2 });
    await tick();

    await login(OTHER);
    expect(localStorage.getItem('obdeck.scope')).toBe(OTHER.workshop.id);
    expect(drafts.hasUnsaved).toBe(false);
  });
});
