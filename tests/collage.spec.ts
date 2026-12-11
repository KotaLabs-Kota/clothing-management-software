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
test('tap-to-edit collage changes photos directly; exact final file is saved/shared with originals', async ({
  page,
}) => {
  const store = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const editor = page.getByRole('region', { name: 'Design collage editor' });
  await expect(editor.getByRole('slider')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Selected photo options' })).toHaveCount(0);
  const initial = await inspect(page);
  expect(initial.pixel[0]).toBeGreaterThan(230);
  expect(initial.pixel[2]).toBeLessThan(25);
  expect((await inspect(page, 1200, 464)).pixel[2]).toBeGreaterThan(230);
  const photo = page.getByRole('button', { name: 'Collage photo 1', exact: true });
  await photo.click();
  await expect(photo).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(page.getByLabel('Photo zoom', { exact: true })).toHaveText('125%');
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  expect((await inspect(page)).bytes).not.toBe(initial.bytes);
  await photo.scrollIntoViewIfNeeded();
  const b = (await photo.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.7, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  const moved = await inspect(page);
  await photo.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  expect((await inspect(page)).bytes).not.toBe(moved.bytes);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await page.getByRole('button', { name: 'Change photo', exact: true }).click();
  await page
    .getByLabel('Replace collage photo', { exact: true })
    .setInputFiles(await colorPhoto(page, 'green'));
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  const changed = await inspect(page);
  expect(changed.pixel[1]).toBeGreaterThan(100);
  expect(changed.pixel[0]).toBeLessThan(25);
  await page.getByRole('button', { name: 'Collage photo 2', exact: true }).click();
  await page.getByRole('button', { name: 'Delete photo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Collage photo 2', exact: true })).toHaveCount(0);
  expect((await inspect(page, 800, 864)).height).toBe(1664);
  await page.getByText('More collage options', { exact: true }).click();
  await page.getByRole('button', { name: 'Reset collage', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Add more photos/ }).click();
  await (
    await chooser
  ).setFiles([await colorPhoto(page, 'green'), await colorPhoto(page, 'purple')]);
  await expect(page.getByRole('button', { name: 'Collage photo 4', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Collage photo 4', exact: true }).click();
  await page.getByRole('button', { name: 'Delete photo', exact: true }).click();
  await page.getByRole('button', { name: 'Collage photo 3', exact: true }).click();
  await page.getByRole('button', { name: 'Delete photo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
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
  await expect(page.getByRole('button', { name: /Add more photos/ })).toBeDisabled();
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
  await page.getByText('More collage options', { exact: true }).click();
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

test('two fingers pinch and pan the selected photo, then one finger continues without a jump', async ({
  page,
}) => {
  await setup(page);
  await page.setViewportSize({ width: 1024, height: 1000 });
  await open(page);
  const photo = page.getByRole('button', { name: 'Collage photo 1', exact: true });
  await photo.scrollIntoViewIfNeeded();
  const b = (await photo.boundingBox())!;
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const touch = (id: number, dx: number, dy = 0) => ({
    id,
    x: x + b.width * dx,
    y: y + b.height * dy,
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [touch(1, -0.1), touch(2, 0.1)],
  });
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeDisabled();
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [touch(1, -0.15, 0.05), touch(2, 0.25, 0.05)],
  });
  await expect(page.getByLabel('Photo zoom', { exact: true })).toHaveText('200%');
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [touch(1, -0.15, 0.05)],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [touch(1, -0.12, 0.08)],
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  await expect(page.getByLabel('Photo zoom', { exact: true })).toHaveText('200%');
  const moved = await inspect(page);
  await photo.click();
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  expect((await inspect(page)).bytes).not.toBe(moved.bytes);
  await expect(page.getByLabel('Photo zoom', { exact: true })).toHaveText('100%');
  await page.screenshot({ path: 'artifacts/collage-touch-editor.png', fullPage: true });
});

test('collage can start with Add more photos even when no designs were selected', async ({
  page,
}) => {
  await setup(page);
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  await page.locator('.nb-photo-card').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Skip design', exact: true }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page
    .getByLabel('Add more collage photos', { exact: true })
    .setInputFiles(await colorPhoto(page, 'red'));
  await expect(page.getByRole('button', { name: 'Collage photo 1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save order', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Save order', exact: true }).click();
  await page.getByRole('button', { name: 'Share on WhatsApp', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).shared?.files?.length)).toBe(2);
});
