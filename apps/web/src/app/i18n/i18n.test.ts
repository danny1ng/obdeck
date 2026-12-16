import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { I18n } from './i18n';

it('translates, fills in values and remembers the language', () => {
  const i18n = TestBed.inject(I18n);
  expect(i18n.translate('start.demo')).toBe('Open the demo');
  expect(i18n.translate('dashboard.secondsAgo', { seconds: 5, value: '12.4' })).toBe(
    '5 s ago: 12.4',
  );
  i18n.setLanguage('de');
  expect(i18n.translate('start.demo')).toBe('Demo öffnen');
  expect(localStorage.getItem('obdeck.language')).toBe('de');
});
