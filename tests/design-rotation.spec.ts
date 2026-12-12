import { test, expect, type Page } from '@playwright/test';
import { setup } from './notebook-fixture';

async function openDesigns(page: Page) {
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  await page.locator('.nb-photo-card').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
}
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

test('gallery/camera design rotation changes actual pixels; four turns restore original and other images stay unchanged', async ({
  page,
}) => {
  const store = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openDesigns(page);
  const file = await pattern(page);
  await page.getByLabel('Choose design images', { exact: true }).setInputFiles(file);
  await expect(page.getByText('1 design image selected', { exact: true })).toBeVisible();
  await page
    .getByLabel('Take design photo', { exact: true })
    .setInputFiles({ ...file, name: 'camera.png' });
  await expect(page.getByText('2 design images selected', { exact: true })).toBeVisible();
  const original = await inspect(page, 'Selected design 1');
  const other = await inspect(page, 'Selected design 2');
  const rotate = page.getByRole('button', { name: 'Rotate design 1', exact: true });
  for (const [i, color] of [
    [1, [0, 0, 255]],
    [2, [255, 255, 0]],
    [3, [0, 128, 0]],
    [4, [255, 0, 0]],
  ] as const) {
    await rotate.click();
    await expect(rotate).toBeEnabled();
    const current = await inspect(page, 'Selected design 1');
    expect([current.width, current.height]).toEqual(i % 2 ? [100, 160] : [160, 100]);
    color.forEach((channel, j) => expect(Math.abs(current.color[j] - channel)).toBeLessThan(12));
  }
  expect((await inspect(page, 'Selected design 1')).bytes).toBe(original.bytes);
  expect(await inspect(page, 'Selected design 2')).toEqual(other);
  await page.getByRole('button', { name: 'Rotate design 2', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Rotate design 2', exact: true })).toBeEnabled();
  expect((await inspect(page, 'Selected design 2')).width).toBe(100);
  await rotate.click();
  await expect(rotate).toBeEnabled();
  const rotated = await inspect(page, 'Selected design 1');
  await page.getByRole('button', { name: 'Continue with designs', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  expect(await inspect(page, 'Selected design 1')).toEqual(rotated);
  await page.getByRole('button', { name: 'Continue with designs', exact: true }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  expect(await inspect(page, 'Design to share 1')).toEqual(rotated);
  const uploaded: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('photos.test/designs/'))
      uploaded.push(request.postDataBuffer()!.toString('base64'));
  });
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        (window as any).rotatedShared = await Promise.all(
          (data.files || []).map(async (file) =>
            btoa(String.fromCharCode(...new Uint8Array(await file.arrayBuffer()))),
          ),
        );
      },
    }),
  );
  await page.getByRole('button', { name: 'Save order', exact: true }).click();
  await page.getByRole('button', { name: 'Share on WhatsApp', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).rotatedShared?.length)).toBe(4);
  const shared: string[] = await page.evaluate(() => (window as any).rotatedShared);
  expect(shared).toHaveLength(4);
  expect(uploaded).toHaveLength(3);
  expect(uploaded[0]).toBe(rotated.bytes);
  expect(shared[1]).toBe(rotated.bytes);
  expect(shared[2]).toBe(uploaded[1]);
  expect(store.order_designs).toHaveLength(3);
});

test('failed rotation keeps the original design and unlocks retry and navigation', async ({
  page,
}) => {
  await setup(page);
  await openDesigns(page);
  await page.getByLabel('Choose design images', { exact: true }).setInputFiles(await pattern(page));
  await expect(page.getByText('1 design image selected', { exact: true })).toBeVisible();
  const original = await inspect(page, 'Selected design 1');
  await page.evaluate(() => {
    const decode = window.createImageBitmap;
    let fail = true;
    window.createImageBitmap = ((...args: any[]) => {
      if (fail) {
        fail = false;
        return Promise.reject(new Error('Test decode failure'));
      }
      return (decode as any)(...args);
    }) as typeof createImageBitmap;
  });
  const rotate = page.getByRole('button', { name: 'Rotate design 1', exact: true });
  await rotate.click();
  await expect(page.getByRole('alert')).toContainText('could not be rotated');
  await expect(rotate).toBeEnabled();
  await expect(
    page.getByRole('button', { name: 'Continue with designs', exact: true }),
  ).toBeEnabled();
  expect(await inspect(page, 'Selected design 1')).toEqual(original);
  await rotate.click();
  await expect(rotate).toBeEnabled();
  expect((await inspect(page, 'Selected design 1')).width).toBe(100);
});

test('rotation blocks continue, removal and wizard back until the image is ready', async ({
  page,
}) => {
  await setup(page);
  await openDesigns(page);
  await page.getByLabel('Choose design images', { exact: true }).setInputFiles(await pattern(page));
  await expect(page.getByText('1 design image selected', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const decode = window.createImageBitmap;
    window.createImageBitmap = ((...args: any[]) =>
      new Promise((resolve) => {
        (window as any).finishRotation = () => (decode as any)(...args).then(resolve);
      })) as typeof createImageBitmap;
  });
  const rotate = page.getByRole('button', { name: 'Rotate design 1', exact: true });
  await rotate.click();
  await expect(rotate).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Continue with designs', exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Remove design 1', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Choose design images', exact: true }),
  ).toBeDisabled();
  await page.evaluate(() => (window as any).finishRotation());
  await expect(rotate).toBeEnabled();
  expect((await inspect(page, 'Selected design 1')).width).toBe(100);
  await expect(
    page.getByRole('button', { name: 'Continue with designs', exact: true }),
  ).toBeEnabled();
});
