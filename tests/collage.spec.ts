import { test, expect, type Page } from '@playwright/test';
import { setup } from './notebook-fixture';
async function colorPhoto(page: Page, color: string) {
  const base64 = await page.evaluate((color) => {
    const c = document.createElement('canvas');
    c.width = 200;
    c.height = 100;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 200, 100);
    ctx.fillStyle = 'yellow';
    ctx.fillRect(0, 0, 50, 100);
    return c.toDataURL().split(',')[1];
  }, color);
  return { name: color + '.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}
async function open(page: Page) {
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  await page.locator('.nb-photo-card').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page
    .getByLabel('Choose design images', { exact: true })
    .setInputFiles([await colorPhoto(page, 'red'), await colorPhoto(page, 'blue')]);
  await page.getByRole('button', { name: 'Continue with designs', exact: true }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
}
async function inspect(page: Page, x = 400, y = 464) {
  return page.getByAltText('Design collage to share', { exact: true }).evaluate(
    async (img: HTMLImageElement, { x, y }) => {
      await img.decode();
      const blob = await (await fetch(img.src)).blob();
      const bytes = await new Promise<string>((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve((r.result as string).split(',')[1]);
        r.readAsDataURL(blob);
      });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      return {
        width: c.width,
        height: c.height,
        bytes,
        pixel: Array.from(ctx.getImageData(x, y, 1, 1).data).slice(0, 3),
      };
    },
    { x, y },
  );
}
test('design-only collage edits, replaces and scrolls; exact final file is saved/shared alongside untouched originals', async ({
  page,
}) => {
  const store = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const initial = await inspect(page);
  expect(initial.pixel[0]).toBeGreaterThan(230);
  expect(initial.pixel[2]).toBeLessThan(25);
  const blue = await inspect(page, 1200, 464);
  expect(blue.pixel[2]).toBeGreaterThan(230);
  const editor = page.getByRole('region', { name: 'Design collage editor' });
  await page.getByRole('slider', { name: 'Zoom photo 1', exact: true }).press('End');
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  expect((await inspect(page)).bytes).not.toBe(initial.bytes);
  const tile = page.getByRole('img', { name: 'Move collage photo 1', exact: true });
  await tile.scrollIntoViewIfNeeded();
  const b = (await tile.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.7, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(
    Number(
      await page
        .getByRole('slider', { name: 'Move photo 1 left or right', exact: true })
        .inputValue(),
    ),
  ).toBeGreaterThan(0.3);
  await page.getByRole('button', { name: 'Fit photo 1', exact: true }).click();
  await page
    .getByRole('button', { name: 'Change photo 1', exact: true })
    .click({ noWaitAfter: true });
  await page
    .getByLabel('Replace collage photo', { exact: true })
    .setInputFiles(await colorPhoto(page, 'green'));
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  const changed = await inspect(page);
  expect(changed.pixel[1]).toBeGreaterThan(100);
  expect(changed.pixel[0]).toBeLessThan(25);
  await page.getByRole('button', { name: 'Remove photo 2', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  await expect(page.getByAltText('Collage photo 2', { exact: true })).toHaveCount(0);
  const single = await inspect(page, 800, 864);
  expect(single.height).toBe(1664);
  await page.getByRole('button', { name: 'Reset collage', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  const scroll = page.getByLabel('Scroll collage photos', { exact: true });
  expect(await scroll.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await scroll.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
  });
  expect(await scroll.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(editor).toContainText('Measurement stays separate');
  await expect(page.getByAltText('Design to share 1', { exact: true })).toBeVisible();
  await expect(page.getByAltText('Design to share 2', { exact: true })).toBeVisible();
  const final = await inspect(page);
  expect(final.bytes).toBe(initial.bytes);
  const uploaded: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().includes('photos.test/designs/'))
      uploaded.push(r.postDataBuffer()!.toString('base64'));
  });
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        (window as any).collageShared = await Promise.all(
          (data.files || []).map(
            (file) =>
              new Promise<string>((resolve) => {
                const r = new FileReader();
                r.onload = () => resolve((r.result as string).split(',')[1]);
                r.readAsDataURL(file);
              }),
          ),
        );
      },
    }),
  );
  await page.getByRole('button', { name: 'Save order', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reset collage', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Share on WhatsApp', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).collageShared?.length)).toBe(4);
  expect(uploaded).toHaveLength(3);
  expect(uploaded[2]).toBe(final.bytes);
  expect(await page.evaluate(() => (window as any).collageShared[3])).toBe(final.bytes);
  expect(store.order_designs).toHaveLength(3);
  expect(store.orders).toHaveLength(1);
});
test('failed collage can retry or be removed without losing originals; processing blocks save', async ({
  page,
}) => {
  await setup(page);
  await open(page);
  await page.evaluate(() => {
    const decode = window.createImageBitmap;
    let fail = true;
    window.createImageBitmap = ((...args: any[]) => {
      if (fail) {
        fail = false;
        return Promise.reject(new Error('Decode failed'));
      }
      return new Promise((resolve) => {
        (window as any).finishCollage = () => (decode as any)(...args).then(resolve);
      });
    }) as typeof createImageBitmap;
  });
  await page.getByRole('button', { name: 'Reset collage', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('collage could not be prepared');
  await page.getByRole('button', { name: 'Retry collage', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeDisabled();
  await expect
    .poll(() => page.evaluate(() => typeof (window as any).finishCollage))
    .toBe('function');
  await page.getByRole('button', { name: 'Remove collage', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  await page.evaluate(() => (window as any).finishCollage());
  await expect(page.getByAltText('Design collage to share', { exact: true })).toHaveCount(0);
  await expect(page.getByAltText('Design to share 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save order', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Share on WhatsApp', exact: true })).toBeEnabled();
});
