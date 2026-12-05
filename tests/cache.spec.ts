import { test, expect } from '@playwright/test';
import { setup, customerId } from './notebook-fixture';

test('navigation reuses lists, dashboard and photos; history tabs load only on demand', async ({
  page,
}) => {
  await setup(page);
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'GET') requests.push(request.url());
  });
  const reads = (table: string) =>
    requests.filter((url) => url.includes(`/rest/v1/${table}?`)).length;
  const photos = () =>
    requests.filter((url) => url.startsWith('https://photos.test/measurements/')).length;
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your shop, at a glance' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Priya Sharma/ }).first()).toBeVisible();
  expect(reads('customers')).toBe(1); // No duplicate count or hidden-form searches.
  expect(reads('measurements')).toBe(0);
  const ordersBefore = reads('orders');
  const nav = page.getByRole('navigation');
  await nav.getByRole('button', { name: 'Customers', exact: true }).click();
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  await expect(page.locator('.nb-photo-card img')).toBeVisible();
  expect(reads('customers')).toBe(1); // Detail seeded from a fresh complete list row.
  expect(reads('measurements')).toBe(1);
  expect(reads('orders')).toBe(ordersBefore);
  expect(reads('bills')).toBe(0);
  expect(photos()).toBe(1);
  await page.locator('.nb-photo-card').click();
  await expect(
    page.getByRole('dialog', { name: 'Measurement photograph', exact: true }).locator('img'),
  ).toBeVisible();
  expect(photos()).toBe(1);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Orders', exact: true }).click();
  await expect(page.getByText('No previous orders.', { exact: true })).toBeVisible();
  expect(reads('orders')).toBe(ordersBefore + 1);
  await page.getByRole('button', { name: 'Bills', exact: true }).click();
  await expect(page.getByText('No previous bills.', { exact: true })).toBeVisible();
  expect(reads('bills')).toBe(1);
  await page.getByRole('button', { name: 'Measurement photos', exact: true }).click();
  await expect(page.locator('.nb-photo-card img')).toBeVisible();
  await nav.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your shop, at a glance' })).toBeVisible();
  expect(reads('orders')).toBe(ordersBefore + 1);
  await nav.getByRole('button', { name: 'Customers', exact: true }).click();
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  await expect(page.locator('.nb-photo-card img')).toBeVisible();
  expect(reads('measurements')).toBe(1);
  expect(photos()).toBe(1);
});

test('reports reuse the selected date range and customer edits invalidate cached views', async ({
  page,
}) => {
  await setup(page);
  let billReads = 0;
  page.on('request', (r) => {
    if (r.method() === 'GET' && r.url().includes('/rest/v1/bills?')) billReads++;
  });
  await page.goto('/#Reports');
  await page.getByRole('button', { name: 'Show records', exact: true }).click();
  await expect(
    page.getByRole('cell', { name: 'Priya Sharma 9876543210', exact: true }),
  ).toBeVisible();
  const before = billReads;
  await page.getByRole('button', { name: 'Show records', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show records', exact: true })).toBeEnabled();
  expect(billReads).toBe(before);
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Customers', exact: true })
    .click();
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  await page.getByRole('button', { name: 'Edit customer', exact: true }).click();
  await page.getByLabel('Full name', { exact: true }).fill('Priya Cache Updated');
  await page.getByRole('button', { name: 'Save customer', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Priya Cache Updated', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Customers', exact: true })
    .click();
  await expect(page.getByRole('button', { name: /Priya Cache Updated.*9876543210/ })).toBeVisible();
  await page.getByRole('navigation').getByRole('button', { name: 'Reports', exact: true }).click();
  await page.getByRole('button', { name: 'Show records', exact: true }).click();
  await expect(
    page.getByRole('cell', { name: 'Priya Cache Updated 9876543210', exact: true }),
  ).toBeVisible();
  expect(billReads).toBe(before + 1);
});

test('cached customer/photo data is encrypted and cleared when access is paused', async ({
  page,
}) => {
  const store = await setup(page);
  await page.goto('/#Customers/' + customerId);
  await expect(page.locator('.nb-photo-card img')).toBeVisible();
  const snapshots = () =>
    page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open('kotalabs-private-cache-v1', 1);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const rows = await new Promise<any[]>((resolve, reject) => {
        const r = db.transaction('entries').objectStore('entries').getAll();
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      db.close();
      return rows.map((row) => ({
        id: row.id,
        bytes: new TextDecoder().decode(row.bytes),
        iv: row.iv.length,
      }));
    });
  await expect.poll(async () => (await snapshots()).length).toBeGreaterThan(0);
  const rows = await snapshots();
  expect(JSON.stringify(rows)).not.toContain('Priya');
  expect(rows.every((row) => row.iv === 12)).toBe(true);
  store.access[0].paused = true;
  store.access[0].pause_reason = 'Paused for cache test';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('body')).toHaveText('Paused for cache test');
  await expect.poll(async () => (await snapshots()).length).toBe(0);
  expect(
    await page.evaluate(async () => {
      const names = await caches.keys();
      for (const name of names) {
        const cache = await caches.open(name);
        for (const r of await cache.keys()) if (/photos\.test|supabase/.test(r.url)) return true;
      }
      return false;
    }),
  ).toBe(false);
});
