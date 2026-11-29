import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
async function studio(page: Page) {
  await page.goto('/#Design%20Studio');
  await expect(page.getByRole('heading', { name: 'The design studio.' })).toBeVisible();
}
async function at(page: Page, x: number, y: number) {
  return await page.locator('.at-canvas').evaluate(
    (svg, p) => {
      const matrix = (svg as SVGSVGElement).getScreenCTM()!;
      const point = new DOMPoint(p.x, p.y).matrixTransform(matrix);
      return { x: point.x, y: point.y };
    },
    { x, y },
  );
}
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}
async function add(page: Page, label: string) {
  await page.getByRole('button', { name: 'Elements', exact: true }).click();
  await page.getByRole('button', { name: `Add ${label}`, exact: true }).click();
}
test('garment fabric colours, patterns, section fill and style changes are undoable', async ({
  page,
}) => {
  await studio(page);
  await page.getByRole('button', { name: 'Fabric', exact: true }).click();
  await page.getByRole('button', { name: 'Fabric colour: Midnight navy', exact: true }).click();
  await expect(page.locator('.at-canvas [data-region=body] path').first()).toHaveAttribute(
    'fill',
    '#243c59',
  );
  await page.getByRole('button', { name: 'Fabric pattern: checks', exact: true }).click();
  await expect(page.locator('.at-canvas pattern path').first()).toBeAttached();
  await page.getByRole('button', { name: 'Fill section or shape', exact: true }).click();
  const cuff = await at(page, 135, 438);
  await page.mouse.click(cuff.x, cuff.y);
  await expect(page.locator('.at-canvas [data-region=left-cuff] path').first()).toHaveAttribute(
    'fill',
    '#25476a',
  );
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.at-canvas [data-region=left-cuff] path').first()).not.toHaveAttribute(
    'fill',
    '#25476a',
  );
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.locator('.at-canvas [data-region=left-cuff] path').first()).toHaveAttribute(
    'fill',
    '#25476a',
  );
  await page.getByRole('button', { name: 'Garment', exact: true }).click();
  await page.getByLabel('Garment collar style').selectOption('mandarin');
  await page.getByLabel('Garment sleeve length').selectOption('short');
  await expect(page.locator('.at-canvas [data-region=left-cuff]')).toHaveCount(0);
  await expect(page.locator('.at-canvas [data-region=collar] path').first()).toHaveAttribute(
    'd',
    /Q360 147/,
  );
});
test('add, drag, resize, rotate, recolour, duplicate, reorder, lock and delete details', async ({
  page,
}) => {
  await studio(page);
  await add(page, 'flap pocket');
  const object = page.locator('.at-canvas [data-object]').first();
  await expect(object).toBeVisible();
  const firstId = await object.getAttribute('data-object');
  await drag(page, await at(page, 420, 345), await at(page, 475, 370));
  await expect(page.getByLabel('Element position x', { exact: true })).toHaveValue('440');
  await expect(page.getByLabel('Element position y', { exact: true })).toHaveValue('325');
  const handle = object.locator('[data-handle=resize]');
  const hb = (await handle.boundingBox())!;
  await drag(
    page,
    { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 },
    { x: hb.x + hb.width / 2 + 30, y: hb.y + hb.height / 2 + 20 },
  );
  await expect
    .poll(async () => Number(await page.getByLabel('Element width', { exact: true }).inputValue()))
    .toBeGreaterThan(82);
  const rotation = object.locator('[data-handle=rotate]');
  const rb = (await rotation.boundingBox())!;
  await drag(
    page,
    { x: rb.x + rb.width / 2, y: rb.y + rb.height / 2 },
    { x: rb.x + rb.width / 2 + 45, y: rb.y + rb.height / 2 + 20 },
  );
  await expect(page.getByLabel('Element rotation', { exact: true })).not.toHaveValue('0');
  await page.getByRole('button', { name: 'Fill section or shape', exact: true }).click();
  const ob = (await object.boundingBox())!;
  await page.mouse.click(ob.x + ob.width / 2, ob.y + ob.height / 2);
  await expect(object.locator('path').first()).toHaveAttribute('fill', '#25476a');
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Backward', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]').last()).toHaveAttribute(
    'data-object',
    firstId!,
  );
  await page.getByRole('button', { name: 'Lock element', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeDisabled();
  await expect(page.locator('.at-canvas [data-handle]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Unlock element', exact: true }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(2);
});
test('front/back layers, clean customer preview, local editable round trip and validation', async ({
  page,
}) => {
  await studio(page);
  await add(page, 'patch pocket');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(0);
  await add(page, 'instruction card');
  await page.getByLabel('Element text', { exact: true }).fill('Add back pleat');
  await page.getByRole('button', { name: 'Customer preview', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Customer garment design preview' })).toBeVisible();
  await expect(page.locator('.at-presentation [data-handle]')).toHaveCount(0);
  await expect(
    page.locator('.at-presentation').getByText('Add back pleat', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Back to studio', exact: true }).click();
  await page.getByRole('button', { name: 'Save / Open', exact: true }).click();
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save design', exact: false }).click();
  const download = await event;
  const bytes = await readFile((await download.path())!);
  const zip = await JSZip.loadAsync(bytes);
  const json = JSON.parse(await zip.file('design.data')!.async('string'));
  expect(json.design.elements.map((e: { view: string }) => e.view)).toEqual(['front', 'back']);
  expect(json.app).toBe('kotalabs-design');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'New design', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(0);
  page.once('dialog', (d) => d.accept());
  await page
    .getByLabel('Open saved design file')
    .setInputFiles({ name: 'KotaLabs-design.zip', mimeType: 'application/zip', buffer: bytes });
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(1);
  await page.getByLabel('Open saved design file').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"app":"other"}'),
  });
  await expect(page.getByRole('status')).toContainText('not a valid');
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(1);
});
test('PNG contains coloured front/back artwork and full design notes reach the tailor message', async ({
  page,
}) => {
  await studio(page);
  await page
    .getByLabel('Tailoring instructions', { exact: true })
    .fill('Ivory collar, two back pleats, no chest pocket.');
  await page.getByRole('button', { name: 'Fabric', exact: true }).click();
  await page.getByRole('button', { name: 'Fabric colour: Sage green', exact: true }).click();
  await page.getByRole('button', { name: 'Save / Open', exact: true }).click();
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PNG', exact: false }).click();
  const download = await event;
  expect(download.suggestedFilename()).toBe('KotaLabs-clothing-design.png');
  const png = await readFile((await download.path())!);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.readUInt32BE(16)).toBe(2880);
  expect(png.readUInt32BE(20)).toBe(2200);
  const coloured = await page.evaluate(async (b64) => {
    const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([data], { type: 'image/png' }));
    const c = document.createElement('canvas');
    c.width = bitmap.width;
    c.height = bitmap.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
    let green = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i + 1] > pixels[i] + 8 && pixels[i + 1] > pixels[i + 2] + 3) green++;
    return green;
  }, png.toString('base64'));
  expect(coloured).toBeGreaterThan(10000);
  await page.getByRole('button', { name: 'Send to tailor', exact: true }).click();
  await expect(page.locator('.message-preview')).toContainText(
    'Ivory collar, two back pleats, no chest pocket.',
  );
  await expect(page.locator('.message-preview')).toContainText('DESIGN DETAILS');
  await expect(page.getByRole('button', { name: 'Share image + message' })).toBeEnabled();
});
test('hidden layers stay out of preview and eraser never punches holes in the garment', async ({
  page,
}) => {
  await studio(page);
  await add(page, 'rectangle');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('button', { name: 'Hide Rectangle', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show Rectangle', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(1);
  const before = await page
    .locator('.at-canvas [data-region=body] path')
    .first()
    .getAttribute('fill');
  await page.getByRole('button', { name: 'Eraser', exact: true }).click();
  const p = await at(page, 330, 330);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(0);
  await expect(page.locator('.at-canvas [data-region=body] path').first()).toHaveAttribute(
    'fill',
    before!,
  );
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(1);
});
test('shape drag, drawing undo, clearing and keyboard shortcuts do not affect hidden studio', async ({
  page,
}) => {
  await studio(page);
  await page.getByRole('button', { name: 'Draw ellipse', exact: true }).click();
  await drag(page, await at(page, 270, 310), await at(page, 410, 400));
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(1);
  await page.getByLabel('Element width', { exact: true }).fill('160');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Clear additions', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Customers', exact: true }).click();
  await page.keyboard.press('Control+z');
  await page.getByRole('button', { name: 'Design Studio', exact: false }).first().click();
  await expect(page.locator('.at-canvas [data-object]')).toHaveCount(1);
});
test.describe('touch-friendly tablet studio', () => {
  test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } });
  test('touch drawing, cancelled gestures, property sheet and mobile layout', async ({
    page,
    context,
  }) => {
    await studio(page);
    await page.getByRole('button', { name: 'Freehand pen', exact: true }).click();
    const p = await at(page, 300, 300),
      q = await at(page, 380, 350);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: p.x, y: p.y }],
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: q.x, y: q.y }],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('.at-canvas [data-object]')).toHaveCount(1);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: p.x + 12, y: p.y + 12 }],
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: q.x + 12, y: q.y + 12 }],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await expect(page.locator('.at-canvas [data-object]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Edit selected detail', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Edit design details' })).toBeVisible();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.getByRole('button', { name: 'Elements', exact: true }).tap();
    await page.getByRole('button', { name: 'Add patch pocket', exact: true }).tap();
    await expect(page.locator('.at-canvas [data-object]')).toHaveCount(2);
    await page.getByRole('button', { name: 'Edit selected detail', exact: true }).click();
    await page.getByRole('dialog').getByLabel('Element width', { exact: true }).fill('95');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
});
