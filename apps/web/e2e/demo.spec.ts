import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const reading = (page: Page, id: string) => page.getByTestId(`reading-${id}`);
/** The number itself, without the figures printed on a dial. */
const valueOf = (page: Page, id: string) => reading(page, id).locator('.reading');

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(violations).toEqual([]);
}

test('the demo opens from the start page and shows changing values', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Demo öffnen' }).click();

  await expect(page.getByText('DEMO', { exact: true })).toBeVisible();
  await expect(page.getByText('Verbunden')).toBeVisible();
  // The demo begins with the engine off, then starts it.
  await expect(valueOf(page, 'battery')).toContainText('12,5');
  await expect(reading(page, 'alternator')).toContainText('Motor aus');
  await expect(valueOf(page, 'alternator')).toContainText('14,2');
  await expect(reading(page, 'alternator')).toContainText('Lädt');
  await expect(valueOf(page, 'battery')).toContainText('12,5');
  await expect(reading(page, 'battery')).toContainText('Vor dem Motorstart');

  const before = await valueOf(page, 'rpm').textContent();
  await expect(valueOf(page, 'rpm')).not.toHaveText(before ?? '');
});

test('an unplugged adapter marks every value as outdated', async ({ page }) => {
  await page.goto('/#/demo');
  await expect(valueOf(page, 'rpm')).toContainText(/\d/);
  for (const id of ['alternator', 'coolant', 'speed']) {
    await expect(valueOf(page, id)).toContainText(/\d/);
  }
  await page.getByRole('button', { name: 'Adapter abziehen' }).click();

  await expect(page.getByRole('alert')).toContainText('Verbindung verloren');
  for (const id of ['rpm', 'alternator', 'battery', 'coolant', 'speed']) {
    await expect(reading(page, id)).toHaveAttribute('data-outdated', 'true');
  }
  await expect(reading(page, 'alternator')).toContainText('Veraltet');

  await page.getByRole('button', { name: 'Neu verbinden' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();
  await expect(reading(page, 'rpm')).toHaveAttribute('data-outdated', 'false');
});

test('without ignition only the battery is shown', async ({ page }) => {
  await page.goto('/#/demo');
  await expect(valueOf(page, 'rpm')).toContainText(/\d/);
  await page.getByRole('button', { name: 'Zündung' }).click();

  await expect(page.getByRole('alert')).toContainText('Zündung einschalten');
  await expect(valueOf(page, 'battery')).toContainText('12,4');
  await expect(valueOf(page, 'alternator')).toContainText('–');
  await expect(valueOf(page, 'rpm')).toContainText('–');
  await expect(reading(page, 'speed')).toHaveCount(0);

  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  await expect(valueOf(page, 'rpm')).toContainText(/\d/);
});

test('the keyboard switches the view', async ({ page }) => {
  await page.goto('/#/demo');
  await expect(page.getByText('Letzte 60 Sekunden')).toBeHidden();
  await page.keyboard.press('v');
  await expect(page.getByText('Letzte 60 Sekunden')).toBeVisible();
});

test('the language is remembered', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('link', { name: 'Open the demo' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Open the demo' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('a browser without Web Bluetooth still offers the demo', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, 'bluetooth');
  });
  await page.goto('/');
  await expect(page.getByText('unterstützt kein Web Bluetooth')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Adapter verbinden' })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Demo öffnen' })).toBeVisible();
});

test('a live page without a connection leads back to the start', async ({ page }) => {
  await page.goto('/#/live');
  await expect(page.getByRole('link', { name: 'Demo öffnen' })).toBeVisible();
});

test('no request leaves the site', async ({ page, baseURL }) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith(baseURL ?? '') && !request.url().startsWith('data:')) {
      foreign.push(request.url());
    }
  });
  await page.goto('/#/demo');
  await expect(valueOf(page, 'rpm')).toContainText(/\d/);
  expect(foreign).toEqual([]);
});

for (const { name, width, height } of [
  { name: 'small laptop', width: 1280, height: 720 },
  { name: 'phone', width: 390, height: 844 },
]) {
  test(`the dashboard fits a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/#/demo');
    await expect(valueOf(page, 'rpm')).toContainText(/\d/);
    const size = await page.evaluate(() => {
      const { scrollWidth, scrollHeight } = document.documentElement;
      return { scrollWidth, scrollHeight };
    });
    expect(size.scrollWidth).toBeLessThanOrEqual(width);
    if (width > 1_000) expect(size.scrollHeight).toBeLessThanOrEqual(height);
  });
}

for (const language of ['de', 'en', 'ru']) {
  test(`the header stays on one line in ${language}`, async ({ page }) => {
    await page.addInitScript(
      (code) => localStorage.setItem('obdeck.language', code),
      language,
    );
    for (const width of [1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/#/demo');
      await page.getByRole('button', { name: /Ignition|Zündung|Зажигание/ }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      const header = await page.getByRole('banner').boundingBox();
      expect(header?.height).toBeLessThan(60);
      await page.goto('about:blank');
    }
  });
}

test('pages meet WCAG AA', async ({ page }) => {
  await page.goto('/');
  await expectAccessible(page);

  await page.goto('/#/demo');
  await expect(valueOf(page, 'rpm')).toContainText(/\d/);
  await expectAccessible(page);
  await page.keyboard.press('v');
  await expectAccessible(page);

  await page.goto('/#/debug');
  await expectAccessible(page);
});
