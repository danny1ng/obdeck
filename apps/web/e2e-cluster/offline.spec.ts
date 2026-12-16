import { expect, test, type Page } from '@playwright/test';

async function openDemoWorkshop(page: Page) {
  await page.goto('/#/workshop');
  await page.getByRole('button', { name: 'Demo-Werkstatt ausprobieren' }).click();
  await expect(page.getByRole('heading', { name: 'Werkstatt' })).toBeVisible();
}

test('a pasted report is parsed, reviewed and saved as an inspection', async ({
  page,
}) => {
  await openDemoWorkshop(page);
  await page.getByRole('link', { name: 'Aus Text importieren' }).click();
  await page.getByLabel('Fahrzeug suchen').fill('bxx123');
  await page.getByRole('button', { name: 'Golf' }).click();

  await page.getByLabel('Berichtstext').fill(`Prüfprotokoll vom 14.12.2026
FIN: WVWZZZ1KZ6W000001
Gespeicherte Codes:
P0301 Fehlzündung Zylinder 1
Ausstehende Codes: P0171
Kühlmitteltemperatur 89 °C
Batteriespannung: 12,5 V
Generator 14,2 V
Dieser Satz ist kein Messwert.`);
  await page.getByRole('button', { name: 'Auswerten' }).click();

  await expect(page.getByText('Dieser Satz ist kein Messwert.')).toBeVisible();
  await expect(page.getByText('Das Auto meldet eine andere FIN')).toBeVisible();
  await expect(page.getByText('WVWZZZ1KZ6W000001').last()).toBeVisible();
  await expect(page.getByText('Fehlzündung Zylinder 1')).toBeVisible();
  await expect(page.getByText('12,5 V', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Prüfung anlegen' }).click();
  await expect(page.getByRole('row', { name: /Batterie/ })).toContainText('12,5 V');
  await expect(page.getByRole('row', { name: /Batterie/ })).toContainText(
    'Aus Text importiert',
  );
  await expect(page.getByRole('row', { name: /Kühlmitteltemperatur/ })).toContainText(
    '89 °C',
  );
});

test('changes made while the API is down survive a reload and sync afterwards', async ({
  page,
  context,
}) => {
  await openDemoWorkshop(page);
  await page.getByLabel('Fahrzeug suchen').fill('bxx123');
  await page.getByRole('button', { name: 'Golf' }).click();
  await page.getByRole('button', { name: 'Neue Prüfung' }).click();
  await expect(page.getByLabel('Beanstandung')).toBeVisible();
  await page.getByLabel('Beanstandung').fill('Vor dem Ausfall');
  await expect(page.getByText('Gespeichert', { exact: true })).toBeVisible();

  await context.route('**/api/**', (route) => route.abort());
  await page.getByLabel('Beanstandung').fill('Ohne Verbindung geschrieben');
  await expect(page.getByText('Nicht gespeichert, neuer Versuch läuft')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Beanstandung')).toHaveValue(
    'Ohne Verbindung geschrieben',
  );
  await expect(page.getByText('Nicht gespeichert, neuer Versuch läuft')).toBeVisible();

  await context.unroute('**/api/**');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('Gespeichert', { exact: true })).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  await expect(page.getByLabel('Beanstandung')).toHaveValue(
    'Ohne Verbindung geschrieben',
  );
  await expect(page.getByText('Gespeichert', { exact: true })).toBeVisible();
});
