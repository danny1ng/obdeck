import { expect, test } from '@playwright/test';

test('a completed inspection gets a report, a PDF and a share link', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await page.goto('/#/workshop');
  await page.getByRole('button', { name: 'Demo-Werkstatt ausprobieren' }).click();
  await expect(page.getByRole('heading', { name: 'Werkstatt' })).toBeVisible();
  await page.getByLabel('Fahrzeug suchen').fill('bxx123');
  await page.getByRole('button', { name: 'Golf' }).click();
  await page.getByRole('button', { name: 'Neue Prüfung' }).click();
  await expect(page.getByLabel('Beanstandung')).toBeVisible();
  await page.getByLabel('Beanstandung').fill('Batterie prüfen');
  await page.getByRole('link', { name: 'Ergebnis' }).click();
  await expect(page.getByRole('heading', { name: 'Bericht' })).toBeVisible();

  await expect(page.getByText('Noch nicht erstellt')).toBeVisible();
  await page.getByRole('button', { name: 'Bericht erstellen' }).click();
  await expect(page.getByText('Fertig', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  const download = page.getByRole('link', { name: 'PDF herunterladen' });
  const pdf = await download.getAttribute('href');
  expect(pdf).toBeTruthy();
  const pdfResponse = await context.request.get(pdf!);
  expect(pdfResponse.status()).toBe(200);
  expect(pdfResponse.headers()['content-type']).toMatch(/application\/pdf/);
  expect((await pdfResponse.body()).subarray(0, 5).toString()).toBe('%PDF-');

  await page.getByRole('button', { name: 'Link erstellen' }).click();
  const linkField = page.getByLabel('Freigabelink');
  await expect(linkField).toBeVisible();
  const url = await linkField.inputValue();
  expect(url).toMatch(/\/api\/reports\/[A-Za-z0-9_-]{40,}$/);

  // A visitor without a session sees the page and the PDF.
  const anonymous = await context.browser()!.newContext();
  const visitor = await anonymous.newPage();
  const response = await visitor.goto(url);
  expect(response?.status()).toBe(200);
  await expect(visitor.getByRole('heading', { name: 'Prüfbericht' })).toBeVisible();
  await expect(visitor.getByText('Batterie prüfen')).toBeVisible();
  const sharedPdf = await anonymous.request.get(`${url}/pdf`);
  expect(sharedPdf.status()).toBe(200);
  expect((await sharedPdf.body()).subarray(0, 5).toString()).toBe('%PDF-');

  await anonymous.close();
  await page.getByRole('button', { name: 'Link widerrufen' }).click();
  await expect(page.getByLabel('Freigabelink')).toBeHidden();
  const gone = await context.request.get(url);
  expect(gone.status()).toBe(404);
});
