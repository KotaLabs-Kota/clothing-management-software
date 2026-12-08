import { test, expect, type Page, type Locator } from '@playwright/test';
import { setup } from './notebook-fixture';

async function open(page: Page) {
  await setup(page);
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  await page.locator('.nb-photo-card').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const canvas = page.getByLabel('Blank drawing canvas');
  await canvas.scrollIntoViewIfNeeded();
  await expect.poll(() => pixels(canvas, 400, 180)).toEqual([255, 255, 255, 255]);
  return canvas;
}
async function pixels(canvas: Locator, x: number, y: number) {
  return canvas.evaluate(
    (c: HTMLCanvasElement, point) =>
      Array.from(c.getContext('2d')!.getImageData(point.x * 1.4, point.y * 1.4, 1, 1).data),
    { x, y },
  );
}
async function snapshot(canvas: Locator) {
  return canvas.evaluate(async (c: HTMLCanvasElement) =>
    Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          'SHA-256',
          c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data,
        ),
      ),
    ),
  );
}
async function line(page: Page, canvas: Locator, y = 180) {
  await canvas.scrollIntoViewIfNeeded();
  const b = (await canvas.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.15, b.y + (b.height * y) / 1200);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.75, b.y + (b.height * y) / 1200, { steps: 40 });
  await page.mouse.up();
}

test('smooth ink exports crisp PNG; undo/redo, eraser and clear preserve the photo background', async ({
  page,
}) => {
  const canvas = await open(page);
  const data = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 500;
    c.height = 600;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffb4c8';
    ctx.fillRect(0, 0, 500, 600);
    return c.toDataURL().split(',')[1];
  });
  await page.getByLabel('Upload temporary design photograph').setInputFiles({
    name: 'pink.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  });
  await expect(page.getByRole('button', { name: 'Use this design', exact: true })).toBeEnabled();
  const background = await pixels(canvas, 400, 180);
  await line(page, canvas);
  const ink = await pixels(canvas, 400, 180);
  expect(ink[2]).toBeLessThan(150);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await pixels(canvas, 400, 180)).toEqual(background);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  expect(await pixels(canvas, 400, 180)).toEqual(ink);
  await page.getByRole('button', { name: 'Eraser', exact: true }).click();
  await line(page, canvas);
  expect(await pixels(canvas, 400, 180)).toEqual(background);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await pixels(canvas, 400, 180)).toEqual(ink);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  expect(await pixels(canvas, 400, 180)).toEqual([255, 255, 255, 255]);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await pixels(canvas, 400, 180)).toEqual(ink);
  await page.getByRole('button', { name: 'Use this design', exact: true }).click();
  const image = page.getByAltText('Selected design 1');
  await expect(image).toBeVisible();
  const exported = await image.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d')!.drawImage(img, 0, 0);
    return {
      w: c.width,
      h: c.height,
      type: (await (await fetch(img.src)).blob()).type,
      pixel: Array.from(c.getContext('2d')!.getImageData(560, 252, 1, 1).data),
    };
  });
  expect(exported).toEqual({ w: 1400, h: 1680, type: 'image/png', pixel: ink });
});

test('coalesced input and release endpoint are captured; cancellation discards only the active stroke', async ({
  page,
}) => {
  const canvas = await open(page);
  const blank = await snapshot(canvas);
  await page.evaluate(() => {
    const create = document.createElement.bind(document);
    (window as any).inkCanvasAllocations = 0;
    document.createElement = ((...args: any[]) => {
      if (args[0] === 'canvas') (window as any).inkCanvasAllocations++;
      return (create as any)(...args);
    }) as typeof document.createElement;
  });
  const b = (await canvas.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.1, b.y + b.height * 0.1);
  await page.mouse.down();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Use this design', exact: true })).toBeDisabled();
  await canvas.evaluate((c: HTMLCanvasElement) => {
    const b = c.getBoundingClientRect();
    const event = new PointerEvent('pointermove', {
      bubbles: true,
      pointerId: 1,
      pointerType: 'mouse',
      clientX: b.x + b.width * 0.6,
      clientY: b.y + b.height * 0.1,
    });
    Object.defineProperty(event, 'getCoalescedEvents', {
      value: () =>
        Array.from(
          { length: 21 },
          (_, i) =>
            new PointerEvent('pointermove', {
              clientX: b.x + b.width * (0.1 + i * 0.025),
              clientY: b.y + b.height * (0.1 + Math.sin((i / 20) * Math.PI) * 0.2),
              pointerType: 'mouse',
              pressure: 0.5,
            }),
        ),
    });
    c.dispatchEvent(event);
  });
  // A second finger/contact must not join or cancel the current pen/mouse stroke.
  await canvas.dispatchEvent('pointerdown', { pointerId: 2, pointerType: 'touch', button: 0 });
  await canvas.dispatchEvent('pointermove', {
    pointerId: 2,
    pointerType: 'touch',
    clientX: 1,
    clientY: 1,
  });
  await canvas.dispatchEvent('pointercancel', { pointerId: 2 });
  // Release without an intervening move: the endpoint must not be dropped.
  await canvas.evaluate((c: HTMLCanvasElement) => {
    const b = c.getBoundingClientRect();
    c.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        pointerId: 1,
        pointerType: 'mouse',
        clientX: b.x + b.width * 0.8,
        clientY: b.y + b.height * 0.1,
      }),
    );
  });
  await page.mouse.up();
  expect((await pixels(canvas, 350, 360))[2]).toBeLessThan(200);
  expect((await pixels(canvas, 790, 120))[2]).toBeLessThan(200);
  const saved = await snapshot(canvas);
  expect(saved).not.toEqual(blank);
  await page.mouse.move(b.x + 40, b.y + 40);
  await page.mouse.down();
  await page.mouse.move(b.x + 90, b.y + 90);
  await canvas.dispatchEvent('pointercancel', { pointerId: 1 });
  await page.mouse.up();
  await expect.poll(() => snapshot(canvas)).toEqual(saved);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => snapshot(canvas)).toEqual(blank);
  expect(await page.evaluate(() => (window as any).inkCanvasAllocations)).toBe(0);
});

test('tablet stylus pressure changes ink width; finger writing works on a narrow screen', async ({
  page,
}) => {
  const canvas = await open(page);
  const cdp = await page.context().newCDPSession(page);
  const b = (await canvas.boundingBox())!;
  for (const [y, pressure] of [
    [180, 0.1],
    [300, 0.9],
  ]) {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: b.x + b.width * 0.15,
      y: b.y + (b.height * y) / 1200,
      button: 'left',
      buttons: 1,
      clickCount: 1,
      pointerType: 'pen',
      force: pressure,
    });
    for (let i = 1; i <= 30; i++)
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: b.x + b.width * (0.15 + i * 0.02),
        y: b.y + (b.height * y) / 1200,
        button: 'left',
        buttons: 1,
        pointerType: 'pen',
        force: pressure,
      });
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: b.x + b.width * 0.75,
      y: b.y + (b.height * y) / 1200,
      button: 'left',
      buttons: 0,
      clickCount: 1,
      pointerType: 'pen',
    });
  }
  const widths = await canvas.evaluate((c: HTMLCanvasElement) =>
    [180, 300].map((y) => {
      const data = c.getContext('2d')!.getImageData(560, y * 1.4 - 15, 1, 30).data;
      return Array.from({ length: 30 }, (_, i) => data[i * 4 + 2]).filter((blue) => blue < 200)
        .length;
    }),
  );
  expect(widths[1]).toBeGreaterThan(widths[0]);
  await page.setViewportSize({ width: 390, height: 844 });
  await canvas.scrollIntoViewIfNeeded();
  const mobile = (await canvas.boundingBox())!;
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: mobile.x + mobile.width * 0.15, y: mobile.y + mobile.height * 0.45 }],
  });
  for (let i = 1; i <= 20; i++)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: mobile.x + mobile.width * (0.15 + i * 0.03), y: mobile.y + mobile.height * 0.45 },
      ],
    });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect((await pixels(canvas, 400, 540))[2]).toBeLessThan(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
