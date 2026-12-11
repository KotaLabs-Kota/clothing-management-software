export type CollageTile = { id: string; file: File; zoom: number; x: number; y: number };
export function collageLayout(count: number) {
  const columns = Math.ceil(Math.sqrt(count));
  const cell = 1600 / Math.max(1, columns);
  return {
    columns,
    cell,
    width: 1600,
    height: 64 + Math.ceil(count / Math.max(1, columns)) * cell,
  };
}
export function collagePlacement(
  width: number,
  height: number,
  cell: number,
  tile: Pick<CollageTile, 'zoom' | 'x' | 'y'>,
) {
  const scale =
    Math.min((cell - 16) / width, (cell - 16) / height) * Math.max(1, Math.min(4, tile.zoom));
  return {
    width: width * scale,
    height: height * scale,
    x: (cell - width * scale) / 2 + (Math.max(-1, Math.min(1, tile.x)) * cell) / 2,
    y: (cell - height * scale) / 2 + (Math.max(-1, Math.min(1, tile.y)) * cell) / 2,
  };
}
// Decode one image at a time and close it, keeping camera-image memory bounded.
export async function makeCollage(
  tiles: CollageTile[],
  cancelled: () => boolean = () => false,
): Promise<File | undefined> {
  if (!tiles.length) return;
  const layout = collageLayout(tiles.length);
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = Math.ceil(layout.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The collage could not be prepared. Please retry.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#30251e';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('VASTRA · DESIGNS', 24, 42);
  for (let i = 0; i < tiles.length; i++) {
    if (cancelled()) return;
    const image = await createImageBitmap(tiles[i].file, { imageOrientation: 'from-image' });
    try {
      if (cancelled()) return;
      const x = (i % layout.columns) * layout.cell,
        y = 64 + Math.floor(i / layout.columns) * layout.cell;
      const p = collagePlacement(image.width, image.height, layout.cell, tiles[i]);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, layout.cell, layout.cell);
      ctx.clip();
      ctx.drawImage(image, x + p.x, y + p.y, p.width, p.height);
      ctx.restore();
      ctx.strokeStyle = '#d8d0c4';
      ctx.strokeRect(x, y, layout.cell, layout.cell);
    } finally {
      image.close();
    }
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.92),
  );
  if (cancelled()) return;
  if (!blob || blob.size > 8 * 1024 * 1024)
    throw new Error('The collage could not be prepared. Try fewer photos.');
  return new File([blob], 'vastra-design-collage.jpg', { type: 'image/jpeg' });
}
