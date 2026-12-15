import { expect, test } from '@playwright/test';

test('a visitor signs in to the demo and reads its data', async ({ page, context }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const before = await fetch('/api/auth/me');
    const demo = await fetch('/api/auth/demo', { method: 'POST' });
    const customers = await fetch('/api/customers');
    const body = (await customers.json()) as { total: number };
    return { before: before.status, demo: demo.status, total: body.total };
  });
  expect(result).toEqual({ before: 401, demo: 201, total: 3 });

  const [cookie] = await context.cookies();
  expect(cookie).toMatchObject({ name: '__Host-obdeck', secure: true, httpOnly: true });
});

test('the dashboard works under the security headers of the server', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));

  const response = await page.goto('/#/demo');
  expect(response?.headers()['content-security-policy']).toContain("default-src 'self'");
  const alternator = page.getByTestId('reading-alternator').locator('.reading');
  await expect(alternator).toContainText('14,2');
  await page.keyboard.press('v');
  await expect(page.getByText('Letzte 60 Sekunden')).toBeVisible();
  expect(problems).toEqual([]);
});

test('the API documentation is available', async ({ page }) => {
  await page.goto('/api/docs/');
  await expect(page.getByText('Open a temporary demo workshop')).toBeVisible();
});
