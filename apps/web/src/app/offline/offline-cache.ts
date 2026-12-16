import {
  HttpErrorResponse,
  HttpResponse,
  type HttpInterceptorFn,
} from '@angular/common/http';
import { account as accountSchema, type Account } from '@obdeck/contracts';
import { catchError, of, tap, throwError } from 'rxjs';

const SCOPE_KEY = 'obdeck.scope';
const ACCOUNT_KEY = 'obdeck.account';
const CACHE_PREFIX = 'obdeck.cache.';
const SAVED_AT = 'obdeck.cache.savedAt';
const MAX_CACHED = 80;

/**
 * Without a network or server the answer is an error instead of data. With a service worker
 * a failed pass-through fetch also turns into `504`, without one the status is `0`.
 */
export function isOfflineStatus(status: number): boolean {
  return status === 0 || status === 502 || status === 503 || status === 504;
}

/** The workshop that local data belongs to. Local data never crosses workshops. */
export function cacheScope(): string {
  return localStorage.getItem(SCOPE_KEY) ?? '';
}

export function rememberAccount(account: Account): void {
  localStorage.setItem(SCOPE_KEY, account.workshop.id);
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
}

export function rememberedAccount(): Account | undefined {
  const stored = localStorage.getItem(ACCOUNT_KEY);
  if (!stored) return undefined;
  try {
    const parsed = accountSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export function forgetAccount(): void {
  localStorage.removeItem(SCOPE_KEY);
  localStorage.removeItem(ACCOUNT_KEY);
}

function storedKeys(): string[] {
  return Object.keys(localStorage).filter((key) => key.startsWith(CACHE_PREFIX));
}

/** Removes what was read for one workshop. */
export function clearCachedResponses(): void {
  for (const key of storedKeys()) localStorage.removeItem(key);
  localStorage.removeItem(SAVED_AT);
}

function readCache(key: string): unknown {
  const raw = localStorage.getItem(key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function writeCache(key: string, body: unknown): void {
  try {
    const order: Record<string, number> = JSON.parse(
      localStorage.getItem(SAVED_AT) ?? '{}',
    );
    const keys = storedKeys();
    // The oldest entries go first when the browser storage fills up.
    if (keys.length >= MAX_CACHED && !keys.includes(key)) {
      const oldest = keys.toSorted((a, b) => (order[a] ?? 0) - (order[b] ?? 0));
      for (const victim of oldest.slice(0, keys.length - MAX_CACHED + 1)) {
        localStorage.removeItem(victim);
        delete order[victim];
      }
    }
    localStorage.setItem(key, JSON.stringify(body));
    order[key] = Date.now();
    localStorage.setItem(SAVED_AT, JSON.stringify(order));
  } catch {
    // Storage full or unavailable: the next attempt may work, nothing breaks.
  }
}

/**
 * Keeps the last successful answer of every read. When the network is gone the app shows
 * that answer instead of an error.
 */
export const offlineCache: HttpInterceptorFn = (request, next) => {
  if (
    request.method !== 'GET' ||
    !request.url.startsWith('/api/') ||
    request.url.startsWith('/api/auth/')
  ) {
    return next(request);
  }
  const key = `${CACHE_PREFIX}${cacheScope()}|${request.urlWithParams}`;
  return next(request).pipe(
    tap((event) => {
      if (event instanceof HttpResponse) writeCache(key, event.body);
    }),
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && isOfflineStatus(error.status)) {
        const cached = readCache(key);
        if (cached !== undefined) {
          return of(new HttpResponse({ body: cached, status: 200 }));
        }
      }
      return throwError(() => error);
    }),
  );
};
