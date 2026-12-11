export type PhotoTransform = { zoom: number; x: number; y: number };
export type Contact = { x: number; y: number };
export function contactFrame(points: Contact[]) {
  const [a, b = a] = points;
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: b === a ? 0 : Math.hypot(b.x - a.x, b.y - a.y),
  };
}
export function movePhoto(
  start: PhotoTransform,
  before: ReturnType<typeof contactFrame>,
  after: ReturnType<typeof contactFrame>,
  rect: { left: number; top: number; width: number; height: number },
): PhotoTransform {
  const zoom = Math.max(
    1,
    Math.min(4, start.zoom * (before.distance > 0 ? after.distance / before.distance : 1)),
  );
  const ratio = zoom / start.zoom;
  // Keep the image point under the fingers anchored as their midpoint moves.
  const anchorX = ((before.x - rect.left) / rect.width - 0.5) * 2;
  const anchorY = ((before.y - rect.top) / rect.height - 0.5) * 2;
  return {
    zoom,
    x: Math.max(
      -1,
      Math.min(1, (start.x - anchorX) * ratio + anchorX + ((after.x - before.x) * 2) / rect.width),
    ),
    y: Math.max(
      -1,
      Math.min(1, (start.y - anchorY) * ratio + anchorY + ((after.y - before.y) * 2) / rect.height),
    ),
  };
}
