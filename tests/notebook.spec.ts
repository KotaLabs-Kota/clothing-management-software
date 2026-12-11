import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { setup, notebookPhoto, customerId } from './notebook-fixture';
const person = /Priya Sharma.*9876543210/;
test('six-section navigation, duplicate prevention and edit retain customers and photo history', async ({
  page,
}) => {
  const store = await setup(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your shop, at a glance' })).toBeVisible();
  if (process.env.NOTEBOOK_SCREENSHOTS)
    await page.screenshot({ path: 'artifacts/notebook-dashboard-tablet.png', fullPage: true });
  const nav = page.getByRole('navigation');
  await expect(nav.getByRole('button')).toHaveCount(6);
  expect(await nav.innerText()).not.toMatch(/Tailor|Settings|Measurements|Studio/);
  await expect(page.getByRole('button', { name: /notification/i })).toHaveCount(0);
  await nav.getByRole('button', { name: 'Customers', exact: true }).click();
  await page.getByRole('button', { name: 'Add customer', exact: true }).click();
  await page.getByLabel('Full name', { exact: true }).fill('Duplicate');
  await page.getByLabel('Mobile number', { exact: true }).fill('9876543210');
  await page.getByRole('button', { name: 'Save customer', exact: true }).click();
  await expect(
    page.getByText('A duplicate customer has not been created.', { exact: false }),
  ).toBeVisible();
  expect(store.customers).toHaveLength(1);
  await page.getByRole('button', { name: 'Open existing customer' }).click();
  await page.getByRole('button', { name: 'Edit customer', exact: true }).click();
  await page.getByLabel('Full name', { exact: true }).fill('Priya Updated');
  await page.getByRole('button', { name: 'Save customer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Priya Updated', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /delete customer|archive customer/i })).toHaveCount(
    0,
  );
  expect(store.customers[0].deleted_at).toBeFalsy();
  await nav.getByRole('button', { name: 'Customers', exact: true }).click();
  await expect(page.getByRole('button', { name: /Priya Updated.*9876543210/ })).toBeVisible();
  expect(store.measurements).toHaveLength(1);
});
test('measurement gallery preview and replacement precede private upload; old photos stay', async ({
  page,
}) => {
  const store = await setup(page);
  await page.goto('/#Customers/' + customerId);
  await page.getByRole('button', { name: 'Add measurement photo', exact: true }).click();
  const file = await notebookPhoto(page);
  await page.getByLabel('Choose measurement photograph', { exact: true }).setInputFiles(file);
  await expect(page.getByAltText('Photograph preview before upload')).toBeVisible();
  expect(store.uploads).toHaveLength(0);
  await page.getByLabel('Choose measurement photograph', { exact: true }).setInputFiles(file);
  // Wait for the replacement image to finish preparing before confirming readability.
  await expect(page.getByRole('button', { name: 'Replace photograph', exact: true })).toBeEnabled();
  await page.getByLabel('I can read the notebook page clearly.').check();
  await page.getByRole('button', { name: 'Save measurement photograph', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add measurement photograph' })).toHaveCount(0);
  expect(store.uploads).toHaveLength(1);
  expect(store.measurements).toHaveLength(2);
  await page.locator('.nb-photo-card').last().click();
  await expect(
    page.getByRole('dialog', { name: 'Measurement photograph', exact: true }),
  ).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/measurement-.*\.jpg/);
});
test('order photo/canvas/notes/preview/Web-Share flow saves selected designs privately', async ({
  page,
}) => {
  const store = await setup(page);
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: person }).click();
  await page.locator('.nb-photo-card').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const c = page.getByLabel('Blank drawing canvas'),
    box = (await c.boundingBox())!;
  await page.mouse.move(box.x + 80, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 200, { steps: 10 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await page.getByRole('button', { name: 'Use this design', exact: true }).click();
  await page.getByRole('button', { name: 'Continue with designs', exact: true }).click();
  await page
    .getByLabel('Stitching instructions', { exact: true })
    .fill('Keep fitting slightly loose.');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByAltText('Design to share 1')).toBeVisible();
  await page.getByRole('button', { name: 'Save order', exact: true }).click();
  await expect(page.getByText(/No WhatsApp delivery is recorded/)).toBeVisible();
  await page.getByRole('button', { name: 'Share on WhatsApp', exact: true }).click();
  const shared = await page.evaluate(() => (window as any).shared);
  expect(shared.files).toHaveLength(3);
  expect(shared.text).toContain('Keep fitting slightly loose.');
  expect(shared.text).toMatch(/^VASTRA — ORDER\n/);
  expect(shared.text).toContain('Customer ID:');
  expect(shared.text).not.toMatch(/Priya Sharma|9876543210|KOTALABS|Customer:|Mobile:/i);
  expect(store.orders).toHaveLength(1);
  expect(store.orders[0]).not.toHaveProperty('design');
  expect(store.uploads).toHaveLength(2);
  expect(store.order_designs[0].order_id).toBe(store.orders[0].id);
});
test('skip design and show separate text/attachment fallback without delivery claims', async ({
  page,
}) => {
  await setup(page, { share: false });
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: person }).click();
  await page.locator('.nb-photo-card').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Skip design', exact: true }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByRole('button', { name: 'Save order', exact: true }).click();
  await page.getByRole('button', { name: 'Share on WhatsApp', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('cannot share these attachments together');
  await page.getByText('If combined sharing is not supported', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Share text first', exact: true })).toBeVisible();
  const message = await page
    .getByRole('textbox', { name: 'Message to share', exact: true })
    .inputValue();
  expect(message).toMatch(/^VASTRA — ORDER\n/);
  expect(message).toContain('Please follow the attached measurement photograph.');
  expect(message).not.toMatch(/Priya Sharma|9876543210|KOTALABS|Customer:|Mobile:/i);
  await expect(
    page.getByRole('button', { name: 'Download attachment', exact: true }),
  ).toBeVisible();
});
test('itemised billing, integer totals, actual PDF bytes and date-filtered report downloads', async ({
  page,
}) => {
  const store = await setup(page);
  await page.goto('/#Create%20Bill');
  await page.getByRole('button', { name: person }).click();
  await page.getByLabel('Amount 1 (₹)', { exact: true }).fill('500');
  await page.getByRole('button', { name: 'Add work item', exact: true }).click();
  await page.getByLabel('Work description 2', { exact: true }).fill('Textile work');
  await page.getByLabel('Amount 2 (₹)', { exact: true }).fill('200');
  await page.getByLabel('Discount (₹, optional)', { exact: true }).fill('50');
  await page.getByLabel('Advance payment (₹, optional)', { exact: true }).fill('100');
  await expect(page.getByLabel('Bill totals')).toContainText('₹550.00');
  await page.getByRole('button', { name: 'Save bill & prepare PDF', exact: true }).click();
  await expect(page.getByText('Bill saved to your shop records.', { exact: true })).toBeVisible();
  expect(store.bills[0].balance_amount).toBe(55000);
  await expect(
    page.getByText('This bill has no linked order. No order designs are attached.'),
  ).toBeVisible();
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF bill', exact: true }).click();
  const bytes = await readFile((await (await event).path())!);
  expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
  expect(bytes.length).toBeGreaterThan(10000);
  await page.getByRole('navigation').getByRole('button', { name: 'Reports', exact: true }).click();
  await page.getByRole('button', { name: 'Show records', exact: true }).click();
  await expect(page.getByRole('table')).toContainText('Textile work');
  const csvEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV report', exact: true }).click();
  const csv = await readFile((await (await csvEvent).path())!, 'utf8');
  expect(csv).toContain('Priya Sharma');
  expect(csv).toContain('550.00');
  const lastRow = csv.trim().split('\r\n').at(-1)!;
  expect(lastRow).toContain('Total');
  expect(lastRow).toContain('650.00');
  const pdfEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDF report', exact: true }).click();
  expect((await pdfEvent).suggestedFilename()).toMatch(/report.*pdf$/);
});
test('tablet/mobile layouts and internal navigation preserve the order draft', async ({ page }) => {
  await setup(page);
  for (const size of [
    { width: 1024, height: 768 },
    { width: 393, height: 873 },
  ]) {
    await page.setViewportSize(size);
    for (const hash of ['Dashboard', 'Customers', 'New%20Order', 'Create%20Bill', 'Reports']) {
      await page.goto('/#' + hash);
      await expect(page.getByRole('navigation')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    }
  }
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: person }).click();
  await page.locator('.nb-photo-card').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Skip design', exact: true }).click();
  await page.getByLabel('Stitching instructions', { exact: true }).fill('Retain this draft');
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Customers', exact: true })
    .click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'New Order', exact: true })
    .click();
  await expect(
    page.getByRole('textbox', { name: 'Stitching instructions', exact: true }),
  ).toHaveValue('Retain this draft');
});
test('authentication gate rejects invalid credentials without a fake successful session', async ({
  page,
}) => {
  await setup(page, { signedIn: false });
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill('owner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('incorrect-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Could not sign in');
  await expect(page.getByRole('navigation')).toHaveCount(0);
});

test('failed photo upload has an honest retry state and reuses its request ID', async ({
  page,
}) => {
  const store = await setup(page);
  const attempts: string[] = [];
  await page.route('https://photos.test/**', async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    attempts.push(route.request().url());
    if (attempts.length === 1)
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({
          error: 'Photo service unavailable. Keep this screen open and retry.',
        }),
      });
    return route.fallback();
  });
  await page.goto('/#Customers/' + customerId);
  await page.getByRole('button', { name: 'Add measurement photo', exact: true }).click();
  await page
    .getByLabel('Choose measurement photograph', { exact: true })
    .setInputFiles(await notebookPhoto(page));
  await page.getByLabel('I can read the notebook page clearly.').check();
  await page.getByRole('button', { name: 'Save measurement photograph', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Photo service unavailable');
  expect(store.measurements).toHaveLength(1);
  await expect(page.getByRole('button', { name: 'Rotate measurement photo' })).toBeDisabled();
  await expect(page.getByLabel('Measurement date', { exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Save measurement photograph', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add measurement photograph' })).toHaveCount(0);
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toBe(attempts[0]);
  expect(store.measurements).toHaveLength(2);
  expect(store.uploads).toHaveLength(1);
});

test('friendly workspace keeps labelled colourful actions and usable targets at narrow widths', async ({
  page,
}) => {
  await setup(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
  const cards = page.locator('.nb-dashboard-actions > button');
  await expect(cards).toHaveCount(4);
  const colours = await cards.evaluateAll((els) =>
    els.map((e) => getComputedStyle(e).backgroundColor),
  );
  expect(new Set(colours).size).toBe(4);
  for (const width of [1366, 1024, 768, 393, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    for (const target of [
      ...(await cards.all()),
      ...(await page.getByRole('navigation').getByRole('button').all()),
    ]) {
      const bounds = await target.boundingBox();
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
      expect(bounds!.width).toBeGreaterThanOrEqual(44);
    }
    if (process.env.NOTEBOOK_SCREENSHOTS && [1024, 393].includes(width)) {
      await page.screenshot({ path: `artifacts/notebook-friendly-${width}.png`, fullPage: true });
    }
  }
});

test('multiple gallery designs and repeated camera captures append, remove, save and share', async ({
  page,
}) => {
  const store = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: person }).click();
  await page.locator('.nb-photo-card').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const photo = await notebookPhoto(page);
  const gallery = page.getByLabel('Choose design images', { exact: true });
  const camera = page.getByLabel('Take design photo', { exact: true });
  await expect(gallery).toHaveAttribute('multiple', '');
  await expect(camera).toHaveAttribute('capture', 'environment');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose design images', exact: true }).click();
  await (await chooser).setFiles([photo, { ...photo, name: 'design-two.jpg' }]);
  await expect(page.getByText('2 design images selected', { exact: true })).toBeVisible();
  for (let i = 0; i < 2; i++) {
    const capture = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Take design photo', exact: true }).click();
    await (await capture).setFiles(photo);
    await expect(page.getByText(`${3 + i} design images selected`, { exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Remove design 2', exact: true }).click();
  await expect(page.getByAltText(/Selected design/)).toHaveCount(3);
  await gallery.setInputFiles([
    { name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') },
    photo,
  ]);
  await expect(page.getByText(/bad.jpg: This photograph could not be opened/)).toBeVisible();
  await expect(page.getByText('4 design images selected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue with designs', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByAltText(/Selected design/)).toHaveCount(4);
  await page.getByRole('button', { name: 'Continue with designs', exact: true }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByAltText(/Design to share/)).toHaveCount(4);
  await page.getByRole('button', { name: 'Save order', exact: true }).click();
  await page.getByRole('button', { name: 'Share on WhatsApp', exact: true }).click();
  const shared = await page.evaluate(() => (window as any).shared);
  expect(shared.files).toHaveLength(6);
  expect(new Set(shared.files.map((f: { name: string }) => f.name)).size).toBe(6);
  expect(shared.files.slice(1).every((f: { type: string }) => f.type === 'image/jpeg')).toBe(true);
  expect(store.uploads).toHaveLength(5);
  expect(store.order_designs).toHaveLength(5);
  expect(store.order_designs.every((d) => d.order_id === store.orders[0].id)).toBe(true);
  expect(store.orders).toHaveLength(1);
  expect(store.orders[0]).not.toHaveProperty('design');
});

test('reopened linked bill shows only the saved designs from its order, with full-size viewing', async ({
  page,
}) => {
  const store = await setup(page);
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: person }).click();
  await page.locator('.nb-photo-card').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const photo = await notebookPhoto(page);
  await page
    .getByLabel('Choose design images', { exact: true })
    .setInputFiles([photo, { ...photo, name: 'second.jpg' }]);
  await expect(page.getByText('2 design images selected', { exact: true })).toBeVisible();
  expect(store.order_designs).toHaveLength(0);
  await page.getByRole('button', { name: 'Continue with designs', exact: true }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByRole('button', { name: 'Save order', exact: true }).click();
  await expect(page.getByText(/Order ORD-1 saved/)).toBeVisible();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Create Bill', exact: true })
    .click();
  await page.getByRole('button', { name: person }).click();
  await page
    .getByRole('combobox', { name: 'Link an order (optional)', exact: true })
    .selectOption(store.orders[0].id);
  await page.getByLabel('Amount 1 (₹)', { exact: true }).fill('500');
  await page.getByRole('button', { name: 'Save bill & prepare PDF', exact: true }).click();
  await expect(page.getByAltText(/Saved order design/)).toHaveCount(3);
  // A different job for this customer must not leak into this bill's gallery.
  store.order_designs.push({
    ...store.order_designs[0],
    id: crypto.randomUUID(),
    order_id: crypto.randomUUID(),
  });
  await page.goto('/#Customers/' + customerId);
  await page.reload();
  await page.getByRole('button', { name: 'Bills', exact: true }).click();
  await page.getByRole('button', { name: 'View / share bill', exact: true }).click();
  const bill = page.getByRole('dialog', { name: 'Customer bill', exact: true });
  await expect(bill.getByAltText(/Saved order design/)).toHaveCount(3);
  for (const width of [1366, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    const totals = (await bill.locator('.nb-totals').boundingBox())!;
    const designsHeading = (await bill
      .getByRole('heading', { name: 'Saved designs', exact: true })
      .boundingBox())!;
    expect(Math.abs(totals.x - designsHeading.x)).toBeLessThan(1);
    const cards = bill.locator('.nb-saved-design-card');
    await expect(cards).toHaveCount(3);
    for (const card of await cards.all()) {
      const frame = (await card.locator('.nb-saved-design-image').boundingBox())!;
      const image = (await card.getByRole('img').boundingBox())!;
      const button = (await card.getByRole('button').boundingBox())!;
      expect(Math.abs(frame.width - frame.height)).toBeLessThan(1);
      expect(Math.abs(button.x - frame.x)).toBeLessThan(1);
      expect(Math.abs(button.width - frame.width)).toBeLessThan(1);
      expect(Math.abs(image.x + image.width / 2 - frame.x - frame.width / 2)).toBeLessThan(1);
      expect(button.y).toBeGreaterThanOrEqual(frame.y + frame.height + 10);
      expect(button.height).toBeGreaterThanOrEqual(44);
    }
    expect(await bill.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (width === 1024) {
      const boxes = await cards.evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect().top),
      );
      expect(Math.abs(boxes[0] - boxes[1])).toBeLessThan(1);
      if (process.env.NOTEBOOK_SCREENSHOTS)
        await bill
          .locator('.nb-saved-design-grid')
          .screenshot({ path: 'artifacts/saved-designs-aligned.png' });
    }
  }
  await page.setViewportSize({ width: 1366, height: 1024 });
  await bill.getByRole('button', { name: 'Open saved design 2', exact: true }).click();
  const full = page.getByRole('dialog', { name: 'Saved design photograph', exact: true });
  await expect(full.getByAltText('Saved design 2', { exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await full.getByRole('button', { name: 'Download', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('design-2.jpg');
  expect(store.uploads).toHaveLength(3);
});

test('design upload failure preserves the draft and retry IDs without confirming a partial order', async ({
  page,
}) => {
  const store = await setup(page);
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: person }).click();
  await page.locator('.nb-photo-card').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const photo = await notebookPhoto(page);
  await page
    .getByLabel('Choose design images', { exact: true })
    .setInputFiles([photo, { ...photo, name: 'second.jpg' }]);
  await expect(page.getByText('2 design images selected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue with designs', exact: true }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const attempted: string[] = [];
  let failed = false;
  await page.route('https://photos.test/designs/**', async (route) => {
    if (route.request().method() === 'PUT') {
      attempted.push(route.request().url());
      if (attempted.length === 2 && !failed) {
        failed = true;
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ error: 'Design upload interrupted. Retry.' }),
        });
        return;
      }
    }
    await route.fallback();
  });
  await page.getByRole('button', { name: 'Save order', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Design upload interrupted');
  expect(store.orders).toHaveLength(0);
  expect(store.order_designs).toHaveLength(1);
  expect(store.order_designs[0].order_id).toBe(null);
  await page.getByRole('button', { name: 'Save order', exact: true }).click();
  await expect(page.getByText(/Order ORD-1 saved/)).toBeVisible();
  expect(attempted[2]).toBe(attempted[0]);
  expect(attempted[3]).toBe(attempted[1]);
  expect(store.order_designs).toHaveLength(3);
  expect(store.orders).toHaveLength(1);
});

test('old Worker blocks saving selected designs honestly before uploading or creating the order', async ({
  page,
}) => {
  const store = await setup(page);
  await page.route('https://photos.test/control-version', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ protocol: 'notebook-control-v1' }),
    }),
  );
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: person }).click();
  await page.locator('.nb-photo-card').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page
    .getByLabel('Choose design images', { exact: true })
    .setInputFiles(await notebookPhoto(page));
  await expect(page.getByText('1 design image selected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue with designs', exact: true }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByRole('button', { name: 'Save order', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Worker needs the design-storage update');
  expect(store.uploads).toHaveLength(0);
  expect(store.orders).toHaveLength(0);
});

test('Reports has no backup or older-record recovery controls and leaves data untouched', async ({
  page,
}) => {
  const store = await setup(page);
  const original = JSON.stringify(store);
  await page.goto('/#Reports');
  await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible();
  await expect(page.getByLabel('Start date')).toBeVisible();
  await expect(page.getByLabel('End date')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show records', exact: true })).toBeVisible();
  await expect(page.locator('main details:visible')).toHaveCount(0);
  await expect(
    page.getByRole('button', {
      name: /backup|photo batch|design batch|older.*records|all shop records/i,
    }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Show records', exact: true }).click();
  await expect(page.getByRole('button', { name: 'PDF report', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'CSV report', exact: true })).toBeVisible();
  expect(JSON.stringify(store)).toBe(original);
});
