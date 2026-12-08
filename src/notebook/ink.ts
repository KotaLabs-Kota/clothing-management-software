import { getStroke } from 'perfect-freehand';

export type InkPoint = [x: number, y: number, pressure: number];
export type InkStroke = {
  points: InkPoint[];
  color: string;
  size: number;
  erase: boolean;
  pen: boolean;
};

// Geometry stays in 1000 × 1200 page units regardless of CSS or export resolution.
export function inkOutline(stroke: InkStroke, complete = true) {
  return getStroke(stroke.points, {
    size: stroke.size,
    thinning: stroke.pen && !stroke.erase ? 0.35 : 0,
    smoothing: 0.65,
    streamline: stroke.erase ? 0 : 0.25,
    simulatePressure: false,
    last: complete,
  });
}

export function inkPath(stroke: InkStroke, complete = true) {
  const outline = inkOutline(stroke, complete);
  if (!outline.length) return '';
  // Quadratic midpoints soften the outline instead of exposing polygon corners.
  const [firstX, firstY] = outline[0];
  let path = `M${firstX},${firstY} Q`;
  for (let i = 0; i < outline.length; i++) {
    const [x, y] = outline[i];
    const [nextX, nextY] = outline[(i + 1) % outline.length];
    path += `${x},${y} ${(x + nextX) / 2},${(y + nextY) / 2} `;
  }
  return path + 'Z';
}

export function inkPoint(
  event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pressure' | 'pointerType'>,
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
): InkPoint {
  return [
    Math.max(0, Math.min(1000, ((event.clientX - rect.left) * 1000) / rect.width)),
    Math.max(0, Math.min(1200, ((event.clientY - rect.top) * 1200) / rect.height)),
    event.pointerType === 'pen' ? Math.max(0, Math.min(1, event.pressure)) : 0.5,
  ];
}
