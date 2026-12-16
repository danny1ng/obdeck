import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function openDemoWorkshop(page: Page) {
  await page.goto('/#/workshop');
  await page.getByRole('button', { name: 'Demo-Werkstatt ausprobieren' }).click();
  await expect(page.getByRole('heading', { name: 'Werkstatt' })).toBeVisible();
}

async function startInspection(page: Page, plate: string, car: string) {
  await openDemoWorkshop(page);
  await page.getByLabel('Fahrzeug suchen').fill(plate);
  await page.getByRole('button', { name: car }).click();
  await page.getByRole('button', { name: 'Neue Prüfung' }).click();
  await expect(page.getByLabel('Kilometerstand')).toBeVisible();
}

async function connectEmulator(page: Page) {
  await page
    .getByRole('navigation', { name: 'Schritte' })
    .getByRole('link', { name: 'Live-Daten' })
    .click();
  await page.getByRole('button', { name: 'Emuliertes Auto verwenden' }).click();
  await expect(page.getByTestId('reading-rpm')).toContainText(/\d/);
}

test('trouble codes, freeze frame and VIN are read from the emulated car', async ({
  page,
}) => {
  await startInspection(page, 'bxx123', 'Golf');

  await page.getByRole('link', { name: 'Fehlercodes' }).click();
  await expect(page.getByRole('alert')).toContainText('Zuerst mit dem Auto verbinden');
  await expect(page.getByRole('button', { name: 'Vom Auto auslesen' })).toBeDisabled();

  await connectEmulator(page);
  await page.getByRole('link', { name: 'Fehlercodes' }).click();
  await page.getByRole('button', { name: /Fehlzündung/ }).click();
  await page.getByRole('button', { name: 'Vom Auto auslesen' }).click();

  const stored = page.getByTestId('codes-stored');
  await expect(stored).toContainText('P0301');
  await expect(stored).toContainText('Fehlzündung Zylinder 1');
  await expect(page.getByTestId('codes-pending')).toContainText('P0171');
  await expect(page.getByTestId('codes-permanent')).toContainText('P0301');
  await expect(page.getByTestId('freeze-frame')).toContainText('1.450 U/min');
  await expect(page.getByTestId('readiness')).toContainText('Katalysator');
  await expect(page.getByTestId('readiness')).toContainText('Nicht abgeschlossen');
  await expect(page.getByTestId('distance-since-cleared')).toContainText('63 km');
  await expect(page.getByTestId('vin-state')).toContainText('andere FIN');
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(violations).toEqual([]);

  await page.getByRole('button', { name: 'Auto mit schwacher Batterie' }).click();
  await page.getByRole('button', { name: 'Vom Auto auslesen' }).click();
  await expect(stored).toContainText('Keine');
  await expect(page.getByTestId('freeze-frame')).toHaveCount(0);
  await expect(page.getByTestId('vin-state')).toContainText('FIN passt zum Fahrzeug');

  await page.reload();
  await expect(stored).toContainText('Keine');
});

test('the battery check measures four situations and saves them', async ({ page }) => {
  test.setTimeout(90_000);
  await startInspection(page, 'bxx123', 'Golf');
  await connectEmulator(page);
  await page.getByRole('link', { name: 'Batterietest' }).click();
  await page.getByRole('button', { name: 'Motor stoppen' }).click();
  await page.waitForTimeout(2_500);
  await expect(page.getByTestId('battery-rest')).toContainText('12,5 V');
  await expect(page.getByTestId('battery-rest')).toContainText('Gut');

  await page.getByRole('button', { name: 'Motor starten' }).click();
  await expect(page.getByTestId('battery-start')).toContainText('10,6 V');
  await expect(page.getByTestId('battery-start')).toContainText('Gut');
  await expect(page.getByRole('button', { name: 'Verbraucher an: weiter' })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId('battery-charging')).toContainText('14,2 V');

  await page.getByRole('button', { name: 'Verbraucher an: weiter' }).click();
  await page.getByRole('button', { name: 'Verbraucher', exact: true }).click();
  await expect(page.getByTestId('battery-loaded')).toContainText('13,9 V', {
    timeout: 15_000,
  });
  await page.getByRole('button', { name: 'In Prüfung speichern' }).click();
  await expect(page.getByText('In der Prüfung gespeichert')).toBeVisible();

  await page.getByRole('link', { name: 'Ergebnis' }).click();
  await expect(page.getByRole('row', { name: /Start, tiefster Wert/ })).toContainText(
    '10,6 V',
  );
  await expect(
    page.getByRole('row', { name: /Generator mit Verbrauchern/ }),
  ).toContainText('13,9 V');
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(violations).toEqual([]);
});
