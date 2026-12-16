import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function openDemoWorkshop(page: Page) {
  await page.goto('/#/workshop');
  await page.getByRole('button', { name: 'Demo-Werkstatt ausprobieren' }).click();
  await expect(page.getByRole('heading', { name: 'Werkstatt' })).toBeVisible();
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(violations).toEqual([]);
}

async function expectFits(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, `${page.url()} at ${width}`).toBeLessThanOrEqual(0);
}

const saved = (page: Page) => page.getByText('Gespeichert', { exact: true });

/** Starts an inspection of the car with the given plate. */
async function startInspection(page: Page, plate: string) {
  await page.getByRole('link', { name: 'Neue Prüfung' }).click();
  await page.getByLabel('Fahrzeug suchen').fill(plate);
  await page.getByRole('button', { name: 'Golf' }).click();
  await expect(page.getByLabel('Kilometerstand')).toBeVisible();
}

test('an inspection from the new car to the history', async ({ page }) => {
  await openDemoWorkshop(page);
  await page.getByRole('link', { name: 'Neue Prüfung' }).click();
  await page.getByRole('button', { name: 'Neues Fahrzeug anlegen' }).click();

  await page.getByRole('button', { name: 'Anlegen und starten' }).click();
  await expect(page.getByText('Bitte ausfüllen.')).toHaveCount(2);
  await page.getByLabel('Name').fill('Dora Entwurf');
  await page.getByLabel('Marke').fill('Seat');
  await page.getByLabel('Modell').fill('Leon');
  await page.getByLabel('Motor').fill('1.6 TDI CAYC');
  await page.getByLabel('Kennzeichen').fill('OHV-S 77');
  await page.getByLabel('FIN').fill('DEM00000000000001');
  await page.getByRole('button', { name: 'Anlegen und starten' }).click();
  await expect(page.getByText('bereits diese FIN')).toBeVisible();
  await page.getByLabel('FIN').fill('DEM00000000000009');
  await page.getByRole('button', { name: 'Anlegen und starten' }).click();

  await expect(page.getByRole('heading', { name: 'Seat Leon' })).toBeVisible();
  await page.getByLabel('Kilometerstand').fill('zwölf');
  await expect(page.getByText('Bitte ganze Kilometer eingeben.')).toBeVisible();
  await page.getByLabel('Kilometerstand').fill('125.840');
  await page.getByLabel('Beanstandung').fill('Springt morgens schlecht an');
  await expect(saved(page)).toBeVisible();

  await page.getByRole('button', { name: 'Weiter' }).click();
  const save = page.getByRole('button', { name: 'Messwerte speichern' });
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Emuliertes Auto verwenden' }).click();
  await expect(page.getByTestId('reading-alternator')).toContainText('14,2');
  await save.click();
  await expect(page.getByText('Messwerte gespeichert: 9')).toBeVisible();

  await page.getByRole('link', { name: 'Ergebnis' }).click();
  await expect(page.getByRole('row', { name: /Batterie/ })).toContainText('12,5 V');
  await expect(page.getByRole('row', { name: /Generator/ })).toContainText('Lädt');
  await expect(page.getByRole('row', { name: /Generator/ })).toContainText('Simuliert');
  await expectFits(page, 390);
  await expectFits(page, 1280);
  await page.getByLabel('Fazit').fill('Batterie prüfen');
  await page.getByRole('button', { name: 'Prüfung abschließen' }).click();
  await expect(page.getByText('Diese Prüfung ist abgeschlossen.')).toBeVisible();
  await expect(saved(page)).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Fazit')).toHaveValue('Batterie prüfen');
  await expect(page.getByLabel('Fazit')).not.toBeEditable();

  await page.getByRole('link', { name: 'Übersicht' }).click();
  await page.getByLabel('Fahrzeug suchen').fill('ohvs77');
  await page.getByRole('button', { name: 'Seat Leon' }).click();
  await expect(page.getByText('125.840 km')).toBeVisible();
  await expect(page.getByText('1.6 TDI CAYC')).toBeVisible();
  await expect(page.getByText('Batterie 12,5 V')).toBeVisible();
});

test('changes from two windows are never lost silently', async ({ page, context }) => {
  await openDemoWorkshop(page);
  await startInspection(page, 'bxx123');
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByLabel('Kilometerstand').fill('1000');
  await expect(saved(other)).toBeVisible();

  await page.getByLabel('Kilometerstand').fill('2000');
  await expect(page.getByRole('alert')).toContainText('Anderswo geändert');
  await page.getByRole('button', { name: 'Andere Version übernehmen' }).click();
  await expect(page.getByLabel('Kilometerstand')).toHaveValue('1000');

  await page.getByLabel('Kilometerstand').fill('3000');
  await expect(saved(page)).toBeVisible();
  await other.reload();
  await expect(other.getByLabel('Kilometerstand')).toHaveValue('3000');
});

test('changes survive a lost connection, and the end of a session is noticed', async ({
  page,
  context,
}) => {
  await openDemoWorkshop(page);
  await startInspection(page, 'bxx123');
  await context.route('**/api/inspections/**', (route) => route.abort());
  await page.getByLabel('Beanstandung').fill('Ohne Netz geschrieben');
  await expect(page.getByText('neuer Versuch läuft')).toBeVisible();
  await context.unroute('**/api/inspections/**');
  await expect(saved(page)).toBeVisible();

  await context.clearCookies();
  await page.getByLabel('Beanstandung').fill('Nach dem Abmelden geschrieben');
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await expect(page.getByText('Ungespeicherte Änderungen bleiben')).toBeVisible();
});

test('the workshop meets WCAG AA and fits a phone', async ({ page }) => {
  await page.goto('/#/workshop');
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await expectAccessible(page);
  await openDemoWorkshop(page);
  await expect(page.getByRole('link', { name: /Golf/ }).first()).toBeVisible();

  const visit = async () => {
    await expectAccessible(page);
    for (const width of [390, 1280]) await expectFits(page, width);
  };
  await visit();
  await page.getByLabel('Fahrzeug suchen').fill('golf');
  await page.getByRole('button', { name: 'Golf' }).click();
  await expect(page.getByRole('img', { name: /12,7 V.*12,6 V.*12,2 V/ })).toBeVisible();
  await visit();
  await page.getByRole('button', { name: 'Bearbeiten' }).click();
  await visit();
  await page
    .getByRole('link', { name: /Abgeschlossen/ })
    .first()
    .click();
  await expect(page.getByLabel('Kilometerstand')).toHaveValue('125840');
  await visit();
  await page.getByRole('link', { name: 'Ergebnis' }).click();
  await expect(page.getByRole('row', { name: /Batterie/ })).toBeVisible();
  await visit();
  await page.getByRole('link', { name: 'Live-Daten' }).click();
  await visit();
  await page.getByRole('button', { name: 'Emuliertes Auto verwenden' }).click();
  await expect(page.getByTestId('reading-rpm')).toContainText(/\d/);
  await visit();
});
