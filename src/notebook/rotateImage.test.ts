import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { rotateImage } from './rotateImage';
const bitmap = { width: 160, height: 100, close: vi.fn() };
const context = { translate: vi.fn(), rotate: vi.fn(), drawImage: vi.fn() };
const canvas = {
  width: 0,
  height: 0,
  getContext: vi.fn(() => context as typeof context | null),
  toBlob: vi.fn((done: BlobCallback, type: string) => done(new Blob(['rotated'], { type }))),
};
beforeEach(() => {
  vi.clearAllMocks();
  canvas.getContext.mockReturnValue(context);
  canvas.toBlob.mockImplementation((done, type) => done(new Blob(['rotated'], { type })));
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => bitmap),
  );
  vi.stubGlobal('document', { createElement: vi.fn(() => canvas) });
});
afterEach(() => vi.unstubAllGlobals());
it('returns the exact original file for a complete turn without re-encoding', async () => {
  const source = new File(['original'], 'design.jpg', { type: 'image/jpeg' });
  expect(await rotateImage(source, 4)).toBe(source);
  expect(createImageBitmap).not.toHaveBeenCalled();
});
it('swaps dimensions and rotates pixels clockwise, preserving the file name and JPEG type', async () => {
  const source = new File(['original'], 'design.jpg', { type: 'image/jpeg' });
  const output = await rotateImage(source, 1);
  expect([canvas.width, canvas.height]).toEqual([100, 160]);
  expect(context.translate).toHaveBeenCalledWith(50, 80);
  expect(context.rotate).toHaveBeenCalledWith(Math.PI / 2);
  expect(context.drawImage).toHaveBeenCalledWith(bitmap, -80, -50);
  expect(output.name).toBe(source.name);
  expect(output.type).toBe('image/jpeg');
  expect(bitmap.close).toHaveBeenCalledOnce();
});
it('keeps PNG drawings as PNG and keeps dimensions for a half turn', async () => {
  const output = await rotateImage(new File(['png'], 'drawing.png', { type: 'image/png' }), 2);
  expect(output.type).toBe('image/png');
  expect([canvas.width, canvas.height]).toEqual([160, 100]);
  expect(context.rotate).toHaveBeenCalledWith(Math.PI);
});
it('closes the decoded bitmap on encoding and canvas failures', async () => {
  const source = new File(['jpeg'], 'design.jpg', { type: 'image/jpeg' });
  canvas.toBlob.mockImplementation((done) => done(null));
  await expect(rotateImage(source, 1)).rejects.toThrow('could not be rotated');
  expect(bitmap.close).toHaveBeenCalledOnce();
  canvas.getContext.mockReturnValue(null);
  await expect(rotateImage(source, 1)).rejects.toThrow('unavailable');
  expect(bitmap.close).toHaveBeenCalledTimes(2);
});
