import { expect, it } from 'vitest';
import { contactFrame, movePhoto } from './collageGestures';
const rect = { left: 0, top: 0, width: 200, height: 200 };
const initial = { zoom: 1, x: 0, y: 0 };
it('drags in page-relative coordinates without changing zoom', () => {
  expect(
    movePhoto(initial, contactFrame([{ x: 100, y: 100 }]), contactFrame([{ x: 120, y: 90 }]), rect),
  ).toEqual({ zoom: 1, x: 0.2, y: -0.1 });
});
it('pinches around the finger midpoint and supports simultaneous two-finger pan', () => {
  expect(
    movePhoto(
      initial,
      contactFrame([
        { x: 80, y: 100 },
        { x: 120, y: 100 },
      ]),
      contactFrame([
        { x: 70, y: 110 },
        { x: 150, y: 110 },
      ]),
      rect,
    ),
  ).toEqual({ zoom: 2, x: 0.1, y: 0.1 });
  const result = movePhoto(
    initial,
    { x: 150, y: 100, distance: 40 },
    { x: 150, y: 100, distance: 80 },
    rect,
  );
  expect(result).toEqual({ zoom: 2, x: -0.5, y: 0 });
});
it('clamps large drags/zoom and handles coincident fingers without invalid numbers', () => {
  expect(
    movePhoto(initial, { x: 100, y: 100, distance: 1 }, { x: 900, y: -900, distance: 100 }, rect),
  ).toEqual({ zoom: 4, x: 1, y: -1 });
  expect(
    movePhoto(initial, { x: 100, y: 100, distance: 0 }, { x: 100, y: 100, distance: 0 }, rect),
  ).toEqual(initial);
});
