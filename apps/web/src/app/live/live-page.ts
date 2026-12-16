import { Component, DestroyRef, inject } from '@angular/core';
import { Dashboard } from '../dashboard/dashboard';
import { SessionStore } from '../session/session-store';

@Component({
  selector: 'app-live-page',
  imports: [Dashboard],
  template: '<app-dashboard class="min-h-dvh" />',
})
export class LivePage {
  constructor() {
    const store = inject(SessionStore);
    inject(DestroyRef).onDestroy(() => void store.leave());
  }
}
