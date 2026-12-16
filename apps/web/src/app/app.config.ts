import {
  provideBrowserGlobalErrorListeners,
  type ApplicationConfig,
} from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withHashLocation,
} from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Static hosts such as GitHub Pages cannot rewrite paths, so routes live in the hash.
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
  ],
};
