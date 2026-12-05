import { test, expect } from '@playwright/test';
import { setup } from './notebook-fixture';
test('Vastra branding, simple page help and KotaLabs credit across all six sections', async ({
  page,
}) => {
  await setup(page);
  await page.goto('/');
  await expect(page).toHaveTitle('Vastra · Your shop');
  await expect(
    page.getByRole('link', { name: 'Vastra dashboard' }).getByAltText('Vastra'),
  ).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('Designed by KotaLabs');
  const pages = [
    ['Dashboard', 'Your shop, at a glance'],
    ['Customers', 'Customers'],
    ['New Order', 'New Order'],
    ['Create Bill', 'Create Bill'],
    ['Reports', 'Reports'],
    ['Expenses', 'Daily expenses'],
  ];
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [tab, heading] of pages) {
      await page.getByRole('navigation').getByRole('button', { name: tab, exact: true }).click();
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${tab} at ${width}px`,
      ).toBe(true);
      await expect(page.getByRole('navigation').getByRole('button')).toHaveCount(6);
    }
  }
});
test('sign-in uses the client name and keeps the designer credit', async ({ page }) => {
  await setup(page, { signedIn: false });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Vastra.' })).toBeVisible();
  await expect(page.getByAltText('Vastra')).toBeVisible();
  await expect(page.getByText('Designed by KotaLabs')).toBeVisible();
});
