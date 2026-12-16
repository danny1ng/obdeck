import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  provideBrowserGlobalErrorListeners,
  type ApplicationConfig,
} from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withHashLocation,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { isDevMode } from '@angular/core';
import { detectSessionEnd } from './api/session-end';
import { offlineCache } from './offline/offline-cache';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Static hosts such as GitHub Pages cannot rewrite paths, so routes live in the hash.
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
    provideHttpClient(withInterceptors([detectSessionEnd, offlineCache])),
    provideServiceWorker('ngsw-worker.js', {
      // Dev server has no built service worker. GitHub Pages has no API to cache.
      enabled: !isDevMode() && HAS_API,
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
