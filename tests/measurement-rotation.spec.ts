import { test, expect, type Page } from '@playwright/test';
import { setup, customerId } from './notebook-fixture';

async function pattern(page: Page) {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 100;
    const ctx = c.getContext('2d')!;
    for (const [color, x, y] of [
      ['red', 0, 0],
      ['green', 80, 0],
      ['blue', 0, 50],
      ['yellow', 80, 50],
    ] as const) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 80, 50);
    }
    return c.toDataURL('image/png').split(',')[1];
  });
  return { name: 'sideways.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}
async function inspect(page: Page, alt: string) {
  const image = page.getByAltText(alt, { exact: true });
  await expect(image).toBeVisible();
  return image.evaluate(async (element: HTMLImageElement) => {
    await element.decode();
    const blob = await (await fetch(element.src)).blob();
    const bytes = await blob.arrayBuffer();
    const canvas = document.createElement('canvas');
    canvas.width = element.naturalWidth;
    canvas.height = element.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(element, 0, 0);
    return {
      width: canvas.width,
      height: canvas.height,
      color: Array.from(ctx.getImageData(15, 15, 1, 1).data).slice(0, 3),
      bytes: btoa(String.fromCharCode(...new Uint8Array(bytes))),
    };
  });
}

async function openCapture(page: Page) {
  await page.goto('/#Customers/' + customerId);
  await page.getByRole('button', { name: 'Add measurement photo', exact: true }).click();
  await page
    .getByLabel('Choose measurement photograph', { exact: true })
    .setInputFiles(await pattern(page));
  await expect(page.getByRole('button', { name: 'Rotate measurement photo' })).toBeEnabled();
}

test('measurement rotation changes saved pixels, four turns restore original, camera replacement resets rotation', async ({
  page,
}) => {
  const store = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openCapture(page);
  const original = await inspect(page, 'Photograph preview before upload');
  const rotate = page.getByRole('button', { name: 'Rotate measurement photo' });
  for (const [i, color] of [
    [1, [0, 0, 255]],
    [2, [255, 255, 0]],
    [3, [0, 128, 0]],
    [4, [255, 0, 0]],
  ] as const) {
    await page.getByLabel('I can read the notebook page clearly.').check();
    await rotate.click();
    await expect(rotate).toBeEnabled();
    await expect(page.getByLabel('I can read the notebook page clearly.')).not.toBeChecked();
    const current = await inspect(page, 'Photograph preview before upload');
    expect([current.width, current.height]).toEqual(i % 2 ? [100, 160] : [160, 100]);
    color.forEach((channel, j) => expect(Math.abs(current.color[j] - channel)).toBeLessThan(12));
  }
  expect((await inspect(page, 'Photograph preview before upload')).bytes).toBe(original.bytes);
  await rotate.click();
  await expect(rotate).toBeEnabled();
  await page
    .getByLabel('Capture measurement photograph', { exact: true })
    .setInputFiles(await pattern(page));
  await expect(rotate).toBeEnabled();
  expect((await inspect(page, 'Photograph preview before upload')).width).toBe(160);
  await rotate.click();
  await expect(rotate).toBeEnabled();
  const rotated = await inspect(page, 'Photograph preview before upload');
  expect(rotated.width).toBe(100);
  const uploaded: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('photos.test/measurements/'))
      uploaded.push(request.postDataBuffer()!.toString('base64'));
  });
  await page.getByLabel('I can read the notebook page clearly.').check();
  await page.getByRole('button', { name: 'Save measurement photograph', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add measurement photograph' })).toHaveCount(0);
  expect(uploaded).toEqual([rotated.bytes]);
  expect(store.measurements).toHaveLength(2);
});

test('measurement rotation failure preserves preview and permits retry; processing blocks conflicting actions', async ({
  page,
}) => {
  await setup(page);
  await openCapture(page);
  const original = await inspect(page, 'Photograph preview before upload');
  await page.evaluate(() => {
    const decode = window.createImageBitmap;
    let fail = true;
    window.createImageBitmap = ((...args: any[]) => {
      if (fail) {
        fail = false;
        return Promise.reject(new Error('Decode failed'));
      }
      return new Promise((resolve) => {
        (window as any).finishRotation = () => (decode as any)(...args).then(resolve);
      });
    }) as typeof createImageBitmap;
  });
  const rotate = page.getByRole('button', { name: 'Rotate measurement photo' });
  await rotate.click();
  await expect(page.getByRole('alert')).toContainText('could not be rotated');
  expect(await inspect(page, 'Photograph preview before upload')).toEqual(original);
  await page.getByLabel('I can read the notebook page clearly.').check();
  await rotate.click();
  await expect(rotate).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Replace photograph', exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Open camera', exact: true })).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Save measurement photograph', exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel('Measurement date', { exact: true })).toBeDisabled();
  await expect(page.getByLabel('I can read the notebook page clearly.')).toBeDisabled();
  await page
    .getByRole('dialog', { name: 'Add measurement photograph' })
    .getByRole('button', { name: 'Close dialog', exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Add measurement photograph' })).toBeVisible();
  await page.evaluate(() => (window as any).finishRotation());
  await expect(rotate).toBeEnabled();
  expect((await inspect(page, 'Photograph preview before upload')).width).toBe(100);
});
