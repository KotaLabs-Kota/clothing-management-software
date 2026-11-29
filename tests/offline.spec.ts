import { test, expect } from '@playwright/test';
test('production app shell, saved records and previously loaded OCR work offline', async ({
  page,
  context,
}) => {
  test.skip(
    !process.env.TEST_URL?.includes('4173'),
    'Run with TEST_URL=http://localhost:4173 against the production preview.',
  );
  test.setTimeout(90000);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Every detail. Every perfect fit.' }),
  ).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))))
    await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  const fixture = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 650;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 900, 650);
    ctx.fillStyle = 'black';
    ctx.font = '32px sans-serif';
    [
      'Customer Name: Offline Test',
      'Mobile: 9876543203',
      'Shirt',
      'Length: 30',
      'Height: 40',
      'Chest: 38',
    ].forEach((t, i) => ctx.fillText(t, 40, 70 + i * 70));
    return c.toDataURL('image/png').split(',')[1];
  });
  const upload = async () =>
    await page
      .locator('input[type=file][accept="image/*"]')
      .last()
      .setInputFiles({
        name: 'offline-bill.png',
        mimeType: 'image/png',
        buffer: Buffer.from(fixture, 'base64'),
      });
  await page.getByRole('button', { name: 'Scan Bills', exact: true }).click();
  await upload();
  await expect(page.getByLabel('Customer name *')).toHaveValue('Offline Test', { timeout: 60000 });
  // Let the cache-first worker finish persisting OCR assets, not just returning them.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const cache = await caches.open('kotalabs-ocr');
        return (await cache.keys()).some((k) => k.url.includes('eng.traineddata'));
      }),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Every detail. Every perfect fit.' }),
  ).toBeVisible();
  await expect(page.getByText('You’re offline.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Customers', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Rahul Sharma' })).toBeVisible();
  await page.getByRole('button', { name: 'Scan Bills', exact: true }).click();
  await upload();
  await expect(page.getByLabel('Customer name *')).toHaveValue('Offline Test', { timeout: 60000 });
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create customer & save' }).click();
  await expect(page.getByText('A little history, beautifully preserved.')).toBeVisible();
  await page.getByRole('button', { name: 'Customers', exact: true }).click();
  await page.getByPlaceholder('Search name, mobile or customer ID…').fill('Offline Test');
  await expect(page.getByRole('cell', { name: 'Offline Test' })).toBeVisible();
});
