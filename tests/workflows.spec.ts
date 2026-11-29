import { test, expect } from '@playwright/test';
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Every detail. Every perfect fit.' }),
  ).toBeVisible();
});
test('customer creation, duplicate prevention, measurement versioning and order workflow', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.getByRole('button', { name: 'Add a customer', exact: true }).click();
  await page.getByLabel('Full name *').fill('Priya Test');
  await page.getByLabel('Mobile number *').fill('9876543201');
  await page.getByRole('button', { name: 'Add customer', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: 'Priya Test' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Measurements', exact: true }).click();
  await page.getByLabel('Length value', { exact: true }).fill('30');
  await page.getByLabel('Height value', { exact: true }).fill('40');
  await page.getByLabel('Chest value', { exact: true }).fill('38.5');
  await page.getByRole('button', { name: 'Save measurements', exact: true }).click();
  await expect(page.getByText('38.5', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Copy and revise measurements' }).click();
  await page.getByLabel('Chest value', { exact: true }).fill('39');
  await page.getByRole('button', { name: 'Save measurements', exact: true }).click();
  await expect(page.getByText('Revised version', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'New order', exact: true }).click();
  await page.getByLabel('Measurement record *').selectOption({ index: 1 });
  await page.getByLabel('Expected delivery *').fill('2026-12-15');
  await page.getByLabel('Assigned tailor').selectOption('TLR-101');
  await page.getByRole('button', { name: 'Create order', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Orders', exact: false }).click();
  await expect(page.getByText('Delivery 15 Dec 2026')).toBeVisible();
  // Close profile if still open, then inspect the persisted state after reload.
  const close = page.getByRole('button', { name: 'Close dialog' });
  if (await close.count()) await close.last().click();
  await page.reload();
  await page.getByRole('button', { name: 'Customers', exact: true }).click();
  await page.getByPlaceholder('Search name, mobile or customer ID…').fill('Priya Test');
  await expect(page.getByRole('cell', { name: 'Priya Test' })).toBeVisible();
  await page.getByRole('button', { name: 'Add customer', exact: true }).click();
  await page.getByLabel('Full name *').fill('Duplicate');
  await page.getByLabel('Mobile number *').fill('9876543201');
  await expect(page.getByText('Already registered as Priya Test', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Add customer', exact: true }).last().click();
  await expect(page.getByRole('alert')).toContainText('belongs to Priya Test');
  expect(errors).toEqual([]);
});
test('drawing tools, undo/redo, PNG export and navigation preserve the drawing', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Design Studio', exact: false }).first().click();
  await page.getByRole('button', { name: 'Shirt front', exact: true }).click();
  await page.getByRole('button', { name: 'Freehand pen', exact: true }).click();
  const canvas = page.getByLabel('Garment drawing canvas.', { exact: false });
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + 100, box!.y + 100);
  await page.mouse.down();
  await page.mouse.move(box!.x + 200, box!.y + 180, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByText('1 strokes', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(
    page.locator('.at-bottom-actions').getByText('0 elements', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.getByText('1 strokes', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Text annotation', exact: true }).click();
  await page.getByLabel('Annotation', { exact: true }).fill('Add a pocket');
  await page.getByRole('button', { name: 'Place on canvas' }).click();
  await canvas.click({ position: { x: 100, y: 60 } });
  await expect(
    page.locator('.at-bottom-actions').getByText('2 elements', { exact: false }),
  ).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save / Open', exact: true }).click();
  await page.getByRole('button', { name: 'Export PNG', exact: false }).click();
  expect((await download).suggestedFilename()).toBe('KotaLabs-clothing-design.png');
  await page.getByRole('button', { name: 'Customers', exact: true }).click();
  await page.getByRole('button', { name: 'Design Studio', exact: false }).first().click();
  await expect(
    page.locator('.at-bottom-actions').getByText('2 elements', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Send to tailor', exact: true }).click();
  await expect(page.getByText('Clothing design.png', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share image + message' })).toBeEnabled();
});
test('backup export and restore validation', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save backup', exact: true }).click();
  expect((await event).suggestedFilename()).toMatch(/KotaLabs-DEMO-backup/);
  await page.getByLabel('Choose shop backup file').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"app":"another"}'),
  });
  await expect(page.getByRole('alert')).toContainText('not a valid KotaLabs shop backup');
  await page.getByLabel('Template field 3').fill('Chest circumference');
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByRole('status')).toContainText('preferences saved');
  await page.reload();
  await expect(page.getByLabel('Template field 3')).toHaveValue('Chest circumference');
});
test('tablet and phone navigation remain usable without page overflow', async ({ page }) => {
  for (const size of [
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    if (size.width < 768) {
      await page.getByRole('button', { name: 'Open navigation' }).click();
      await page.getByRole('button', { name: 'Customers', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Your customers.' })).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});
test('real browser OCR recognizes a printed bill and requires verification before saving', async ({
  page,
}) => {
  test.setTimeout(120000);
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1000;
    c.height = 900;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = 'black';
    ctx.font = '36px sans-serif';
    [
      'KOTALABS TAILORS',
      'Customer Name: OCR Test',
      'Mobile: 9876543202',
      'Garment: Shirt',
      'Length: 30',
      'Height: 40',
      'Chest: 38',
      'Waist: 34',
      'Date: 28/11/2026',
      'Notes: Blue fabric',
    ].forEach((t, i) => ctx.fillText(t, 50, 80 + i * 70));
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByRole('button', { name: 'Scan Bills', exact: true }).click();
  await page
    .locator('input[type=file][accept="image/*"]')
    .last()
    .setInputFiles({
      name: 'test-bill.png',
      mimeType: 'image/png',
      buffer: Buffer.from(base64, 'base64'),
    });
  await expect(page.getByLabel('Customer name *')).toHaveValue('OCR Test', { timeout: 90000 });
  await expect(page.getByLabel('Mobile number *')).toHaveValue('9876543202');
  await expect(page.getByRole('button', { name: 'Create customer & save' })).toBeDisabled();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create customer & save' }).click();
  await expect(
    page.getByRole('heading', { name: 'A little history, beautifully preserved.' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Customers', exact: true }).click();
  await page.getByPlaceholder('Search name, mobile or customer ID…').fill('9876543202');
  await expect(page.getByRole('cell', { name: 'OCR Test' })).toBeVisible();
});
test('20,000 customers and measurement records remain searchable with bounded result rendering', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('kotalabs-kotalabs-demo', 2);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const tx = db.transaction(['customers', 'measurements'], 'readwrite'),
      stamp = new Date().toISOString();
    for (let i = 0; i < 20000; i++) {
      const id = `CUS-SCALE-${i}`;
      tx.objectStore('customers').put({
        id,
        name: `Scale Customer ${i}`,
        phone: String(9000000000 + i),
        address: 'Kota',
        notes: '',
        createdAt: stamp,
        updatedAt: stamp,
      });
      tx.objectStore('measurements').put({
        id: `MSR-SCALE-${i}`,
        customerId: id,
        garmentType: 'Shirt',
        unit: 'in',
        date: '2026-11-28',
        fields: [
          { label: 'Length', value: '30', required: true },
          { label: 'Height', value: '40', required: true },
        ],
        notes: '',
        createdAt: stamp,
        updatedAt: stamp,
      });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await page.getByRole('button', { name: 'Customers', exact: true }).click();
  await page.getByPlaceholder('Search name, mobile or customer ID…').fill('Scale Customer 19999');
  await expect(page.getByRole('cell', { name: 'Scale Customer 19999' })).toBeVisible();
  expect(await page.locator('tbody tr').count()).toBe(1);
  await page.getByRole('button', { name: 'Measurements', exact: true }).click();
  await page.getByPlaceholder('Search customer, mobile or garment…').fill('Scale Customer 19999');
  await expect(page.getByRole('cell', { name: 'Scale Customer 19999' })).toBeVisible();
  expect(await page.locator('tbody tr').count()).toBe(1);
  await page.getByRole('button', { name: 'New measurements', exact: true }).click();
  await page.getByPlaceholder('Find a customer by name or mobile…').fill('Scale Customer 19999');
  await page.getByRole('button', { name: 'Scale Customer 19999', exact: false }).click();
  await expect(page.getByPlaceholder('Find a customer by name or mobile…')).toHaveValue(
    'Scale Customer 19999 · 9000019999',
  );
});
