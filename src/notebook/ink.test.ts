import { describe, expect, it } from 'vitest';
import { inkOutline, inkPath, inkPoint, type InkStroke } from './ink';
const stroke = (changes: Partial<InkStroke> = {}): InkStroke => ({
  points: Array.from({ length: 60 }, (_, i) => [100 + i * 4, 100, 0.5]),
  color: '#17324d',
  size: 8,
  erase: false,
  pen: false,
  ...changes,
});
const thickness = (s: InkStroke) => {
  const ys = inkOutline(s)
    .filter(([x]) => x > 160 && x < 240)
    .map(([, y]) => y);
  return Math.max(...ys) - Math.min(...ys);
};
describe('smooth handwriting', () => {
  it('produces a closed curved outline for lines and tap dots without invalid coordinates', () => {
    for (const points of [stroke().points, [[30, 40, 0.5]] as [number, number, number][]]) {
      const path = inkPath(stroke({ points }));
      expect(path).toMatch(/^M.*Q.*Z$/);
      expect(path).not.toMatch(/NaN|Infinity/);
    }
    expect(inkPath(stroke({ points: [] }))).toBe('');
  });
  it('uses real stylus pressure but keeps mouse/finger/eraser thickness steady', () => {
    const low = stroke({ pen: true, points: stroke().points.map(([x, y]) => [x, y, 0.1]) });
    const high = stroke({ pen: true, points: stroke().points.map(([x, y]) => [x, y, 0.9]) });
    expect(thickness(high)).toBeGreaterThan(thickness(low) * 1.4);
    expect(thickness({ ...high, pen: false })).toBeCloseTo(thickness({ ...low, pen: false }));
    expect(thickness({ ...high, erase: true })).toBeCloseTo(thickness({ ...low, erase: true }));
  });
  it('reduces small input wobble without straightening a deliberate curve', () => {
    const points = stroke().points.map(
      ([x, , p], i) => [x, 100 + (i % 2 ? 1 : -1), p] as [number, number, number],
    );
    const outline = inkOutline(stroke({ points }));
    const upper = outline.filter(([x, y]) => x > 160 && x < 240 && y < 100).map(([, y]) => y);
    expect(Math.max(...upper) - Math.min(...upper)).toBeLessThan(2);
    const curve = inkOutline(
      stroke({
        points: [
          [100, 100, 0.5],
          [130, 50, 0.5],
          [160, 100, 0.5],
        ],
      }),
    );
    expect(Math.min(...curve.map(([, y]) => y))).toBeLessThan(80);
  });
  it('maps CSS coordinates to the same page on tablet/mobile, clamps edges and preserves zero pen pressure', () => {
    const event = { clientX: 160, clientY: 200, pressure: 0, pointerType: 'pen' };
    expect(inkPoint(event, { left: 10, top: 20, width: 300, height: 360 })).toEqual([500, 600, 0]);
    expect(
      inkPoint({ ...event, pointerType: 'touch' }, { left: 10, top: 20, width: 300, height: 360 }),
    ).toEqual([500, 600, 0.5]);
    expect(
      inkPoint(
        { ...event, clientX: -20, clientY: 9000 },
        { left: 10, top: 20, width: 700, height: 840 },
      ),
    ).toEqual([0, 1200, 0]);
  });
});
