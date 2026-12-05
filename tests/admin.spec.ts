import { test, expect } from '@playwright/test';
import { setup } from './notebook-fixture';

test('ordinary shop has no admin navigation and direct admin route denies access', async ({
  page,
}) => {
  await setup(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your shop, at a glance' })).toBeVisible();
  await expect(page.getByRole('link', { name: /admin/i })).toHaveCount(0);
  await page.goto('/#super-admin');
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause shop access' })).toHaveCount(0);
});

test('paused shop hides its workspace without hiding admin resume', async ({ page }) => {
  await setup(page, { paused: true });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Maintenance in progress' })).toBeVisible();
  await expect(page.locator('body')).toHaveText('Maintenance in progress');
  await expect(page.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('heading')).toHaveCSS('color', 'rgb(185, 28, 28)');
  await expect(page.getByRole('heading')).toHaveCSS('font-weight', '800');
  await expect(page.getByRole('navigation')).toHaveCount(0);
});

test('admin inspection, photo viewing, audited pause/resume and no shop editing', async ({
  page,
}) => {
  const store = await setup(page, { admin: true });
  await page.goto('/#super-admin');
  await expect(page.getByRole('heading', { name: 'Shop access control' })).toBeVisible();
  await expect(page.getByText('Priya Sharma', { exact: true })).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.getByLabel('Records', { exact: true }).selectOption('measurements');
  await page.getByRole('button', { name: 'View private photo' }).click();
  await expect(page.getByRole('dialog', { name: 'Measurement photograph' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Measurement notebook page dated/ })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause shop access' })).toBeDisabled();
  await page.getByLabel('Reason for access change').fill('Maintenance review');
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Pause shop access' }).click();
  await expect(page.getByRole('heading', { name: 'Shop paused', exact: true })).toBeVisible();
  expect(store.access[0].paused).toBe(true);
  await page.getByLabel('Reason for access change').fill('Review completed');
  await page.getByRole('button', { name: 'Resume shop', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Shop active', exact: true })).toBeVisible();
  await page.getByLabel('Records', { exact: true }).selectOption('audit');
  await expect(page.getByText('Review completed', { exact: true })).toBeVisible();
  expect(store.audit.map((a) => a.action)).toEqual(['resume', 'pause']);
});

test('admin cannot pause before Worker verification; missing access service fails closed', async ({
  page,
}) => {
  await setup(page, { admin: true, mediaVerified: false });
  await page.goto('/#super-admin');
  await page.getByLabel('Reason for access change').fill('Check lock');
  await expect(page.getByRole('button', { name: 'Pause shop access' })).toBeDisabled();
  await page.route('**/rest/v1/rpc/notebook_access', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ message: 'Unavailable' }),
    }),
  );
  await page.reload();
  await expect(
    page.getByText('Access could not be checked. Connect to the internet and retry.'),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Shop access control' })).toHaveCount(0);
});

test('an already-open owner workspace reacts to pause and resume checks', async ({ page }) => {
  const store = await setup(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your shop, at a glance' })).toBeVisible();
  store.access[0].paused = true;
  store.access[0].pause_reason = 'Maintenance in progress';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { name: 'Maintenance in progress' })).toBeVisible();
  await expect(page.locator('body')).toHaveText('Maintenance in progress');
  await expect(page.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('heading')).toHaveCSS('color', 'rgb(185, 28, 28)');
  await expect(page.getByRole('heading')).toHaveCSS('font-weight', '800');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  store.access[0].paused = false;
  store.access[0].pause_reason = null;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { name: 'Your shop, at a glance' })).toBeVisible();
});

test('pause reason is plain text, wraps on mobile and contains no extra controls', async ({
  page,
}) => {
  const store = await setup(page, { paused: true });
  const reason = 'भुगतान बाकी है\n<img src=x onerror="window.injected=true">';
  store.access[0].pause_reason = reason;
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  await expect(page.getByRole('heading')).toHaveText(reason);
  await expect(page.locator('body')).toHaveText(reason);
  await expect(page.locator('main img, main button, main a')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => (window as any).injected)).toBeUndefined();
});
