import { Component, DestroyRef, inject } from '@angular/core';
import { Dashboard } from '../dashboard/dashboard';
import { SessionStore } from '../session/session-store';

@Component({
  selector: 'app-demo-page',
  imports: [Dashboard],
  template: '<app-dashboard class="min-h-dvh" />',
})
export class DemoPage {
  constructor() {
    const store = inject(SessionStore);
    store.startDemo();
    inject(DestroyRef).onDestroy(() => void store.leave());
  }
}
