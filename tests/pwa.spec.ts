import { test, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { setup } from './notebook-fixture';

test.skip(
  process.env.TEST_BUILT_PWA !== '1',
  'Requires the production PWA build with mocked public configuration.',
);

test('paused owner registers the real service worker and applies a waiting update without extra UI', async ({
  page,
}) => {
  await setup(page, { paused: true });
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'pwa-boots',
      String(Number(sessionStorage.getItem('pwa-boots') || 0) + 1),
    );
  });
  await page.goto('/');
  await expect(page.locator('body')).toHaveText('Maintenance in progress');
  await expect
    .poll(() =>
      page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active)),
    )
    .toBe(true);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  await expect(page.locator('body')).toHaveText('Maintenance in progress');
  const before = await page.evaluate(() => Number(sessionStorage.getItem('pwa-boots')));
  const original = await readFile('dist/sw.js', 'utf8');
  try {
    await writeFile('dist/sw.js', original + '\n// production upgrade regression ' + Date.now());
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())!.update();
    });
    await expect
      .poll(
        async () => {
          try {
            return await page.evaluate(() => Number(sessionStorage.getItem('pwa-boots')));
          } catch {
            return 0;
          }
        },
        { timeout: 30000 },
      )
      .toBeGreaterThan(before);
    await expect(page.locator('body')).toHaveText('Maintenance in progress');
    await expect(page.getByRole('button')).toHaveCount(0);
  } finally {
    await writeFile('dist/sw.js', original);
  }
});

test('administrator-only entry also registers the real service worker', async ({ page }) => {
  await setup(page, { admin: true });
  await page.goto('/#super-admin');
  await expect(page.getByRole('heading', { name: 'Shop access control' })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active)),
    )
    .toBe(true);
});

test('active shop keeps update confirmation instead of auto-reloading unsaved work', async ({
  page,
}) => {
  await setup(page);
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'pwa-boots',
      String(Number(sessionStorage.getItem('pwa-boots') || 0) + 1),
    );
  });
  await page.goto('/');
  await expect
    .poll(() =>
      page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active)),
    )
    .toBe(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your shop, at a glance' })).toBeVisible();
  const before = await page.evaluate(() => Number(sessionStorage.getItem('pwa-boots')));
  const original = await readFile('dist/sw.js', 'utf8');
  try {
    await writeFile('dist/sw.js', original + '\n// active shop upgrade regression ' + Date.now());
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())!.update();
    });
    await expect(page.getByRole('button', { name: 'Update app', exact: true })).toBeVisible();
    expect(await page.evaluate(() => Number(sessionStorage.getItem('pwa-boots')))).toBe(before);
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Update app', exact: true }).click();
    await expect
      .poll(async () => {
        try {
          return await page.evaluate(() => Number(sessionStorage.getItem('pwa-boots')));
        } catch {
          return 0;
        }
      })
      .toBeGreaterThan(before);
  } finally {
    await writeFile('dist/sw.js', original);
  }
});
