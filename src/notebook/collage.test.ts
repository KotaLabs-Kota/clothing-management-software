import { afterEach, expect, it, vi } from 'vitest';
import { collageLayout, collagePlacement, makeCollage, type CollageTile } from './collage';
afterEach(() => vi.unstubAllGlobals());
it('fits originals without cropping and clamps zoom/panning within each cell', () => {
  expect(collageLayout(2)).toEqual({ width: 1600, height: 864, columns: 2, cell: 800 });
  const tile = { zoom: 1, x: 0, y: 0 };
  expect(collagePlacement(200, 100, 800, tile)).toEqual({ width: 784, height: 392, x: 8, y: 204 });
  expect(collagePlacement(200, 100, 800, { zoom: 99, x: 9, y: -9 })).toEqual(
    collagePlacement(200, 100, 800, { zoom: 4, x: 1, y: -1 }),
  );
  for (let n = 1; n <= 100; n++) {
    const layout = collageLayout(n);
    expect(layout.width * layout.height).toBeLessThan(5_000_000);
  }
});
it('empty selection omits collage and decoded bitmaps close on success, cancellation and render error', async () => {
  expect(await makeCollage([])).toBeUndefined();
  const close = vi.fn();
  const image = { width: 200, height: 100, close };
  const decode = vi.fn(async () => image);
  const drawImage = vi.fn();
  const ctx = {
    fillRect: vi.fn(),
    fillText: vi.fn(),
    save: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    restore: vi.fn(),
    strokeRect: vi.fn(),
    drawImage,
  };
  vi.stubGlobal('createImageBitmap', decode);
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ctx,
      toBlob: (cb: (b: Blob) => void) => cb(new Blob(['jpeg'], { type: 'image/jpeg' })),
    }),
  });
  const tile: CollageTile = {
    id: 'one',
    file: new File(['photo'], 'one.jpg'),
    zoom: 1,
    x: 0,
    y: 0,
  };
  expect((await makeCollage([tile]))?.name).toBe('vastra-design-collage.jpg');
  expect(close).toHaveBeenCalledTimes(1);
  let calls = 0;
  expect(await makeCollage([tile], () => ++calls > 1)).toBeUndefined();
  expect(close).toHaveBeenCalledTimes(2);
  drawImage.mockImplementation(() => {
    throw new Error('Render failed');
  });
  await expect(makeCollage([tile])).rejects.toThrow('Render failed');
  expect(close).toHaveBeenCalledTimes(3);
});
