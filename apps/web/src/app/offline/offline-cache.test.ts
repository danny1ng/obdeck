import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Account } from '@obdeck/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearCachedResponses,
  offlineCache,
  rememberAccount,
  rememberedAccount,
} from './offline-cache';

const ACCOUNT: Account = {
  workshop: {
    id: '019b0000-0000-7000-8000-000000000001',
    name: 'Test',
    expiresAt: null,
  },
  user: { email: 'me@example.com' },
};

describe('offline cache', () => {
  let http: HttpTestingController;
  let client: HttpClient;

  beforeEach(() => {
    localStorage.clear();
    rememberAccount(ACCOUNT);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([offlineCache])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
  });

  const get = async () => {
    const body = await new Promise<unknown>((resolve, reject) => {
      client.get('/api/vehicles?search=golf').subscribe({ next: resolve, error: reject });
    });
    return body;
  };

  it('serves the last answer when the network is gone', async () => {
    const first = get();
    http.expectOne('/api/vehicles?search=golf').flush({ items: [], total: 0 });
    expect(await first).toEqual({ items: [], total: 0 });

    const second = get();
    http.expectOne('/api/vehicles?search=golf').error(new ProgressEvent('error'));
    expect(await second).toEqual({ items: [], total: 0 });
  });

  it('does not serve a cached answer when the server answers with an error', async () => {
    const first = get();
    http.expectOne('/api/vehicles?search=golf').flush({ items: [], total: 0 });
    await first;
    const second = get();
    http
      .expectOne('/api/vehicles?search=golf')
      .flush(null, { status: 500, statusText: 'Server Error' });
    await expect(second).rejects.toBeDefined();
  });

  it('treats a gateway timeout of the service worker as offline too', async () => {
    const first = get();
    http.expectOne('/api/vehicles?search=golf').flush({ items: [], total: 0 });
    await first;
    const second = get();
    http
      .expectOne('/api/vehicles?search=golf')
      .flush(null, { status: 504, statusText: 'Gateway Timeout' });
    expect(await second).toEqual({ items: [], total: 0 });
  });

  it('keeps one workshop out of the cache of another', async () => {
    const first = get();
    http.expectOne('/api/vehicles?search=golf').flush({ items: [], total: 1 });
    await first;

    rememberAccount({
      ...ACCOUNT,
      workshop: { ...ACCOUNT.workshop, id: '019b0000-0000-7000-8000-000000000002' },
    });
    const second = get();
    http.expectOne('/api/vehicles?search=golf').error(new ProgressEvent('error'));
    await expect(second).rejects.toBeDefined();
  });

  it('serves nothing after the cache was cleared', async () => {
    const first = get();
    http.expectOne('/api/vehicles?search=golf').flush({ items: [], total: 0 });
    await first;
    clearCachedResponses();
    const second = get();
    http.expectOne('/api/vehicles?search=golf').error(new ProgressEvent('error'));
    await expect(second).rejects.toBeDefined();
  });

  it('never caches reads of the session', async () => {
    const first = new Promise((resolve) =>
      client.get('/api/auth/me').subscribe({ next: resolve, error: resolve }),
    );
    http.expectOne('/api/auth/me').flush(ACCOUNT);
    await first;
    const second = new Promise((resolve) =>
      client.get('/api/auth/me').subscribe({ error: resolve }),
    );
    http.expectOne('/api/auth/me').error(new ProgressEvent('error'));
    await second;
    expect(
      Object.keys(localStorage).filter((key) => key.startsWith('obdeck.cache.')),
    ).toEqual([]);
  });

  it('remembers the account and can forget it', () => {
    expect(rememberedAccount()).toEqual(ACCOUNT);
    localStorage.setItem('obdeck.account', '{broken');
    expect(rememberedAccount()).toBeUndefined();
  });
});
