import { inject } from '@angular/core';
import { Router, type Routes } from '@angular/router';
import { SessionStore } from './session/session-store';
import { StartScreen } from './start/start-screen';

/** A real connection needs a click, so a direct visit leads back to the start. */
const hasAdapter = () =>
  inject(SessionStore).mode() === 'adapter' || inject(Router).createUrlTree(['/']);

const workshop: Routes = [
  {
    path: 'workshop',
    loadComponent: async () => (await import('./workshop/workshop')).Workshop,
    loadChildren: async () => (await import('./workshop/workshop.routes')).workshopRoutes,
  },
];

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: StartScreen },
  {
    path: 'demo',
    loadComponent: async () => (await import('./live/demo-page')).DemoPage,
  },
  {
    path: 'live',
    canActivate: [hasAdapter],
    loadComponent: async () => (await import('./live/live-page')).LivePage,
  },
  {
    path: 'debug',
    loadComponent: async () => (await import('./explorer/explorer')).Explorer,
  },
  ...(HAS_API ? workshop : []),
  { path: '**', redirectTo: '' },
];
