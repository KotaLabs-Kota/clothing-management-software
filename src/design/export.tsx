import { renderToStaticMarkup } from 'react-dom/server';
import { DesignSheet, sheetLayout } from './artwork';
import type { Design, View } from './model';

/** Self-contained vector artwork: no external images, fonts, scripts or cloud uploads. */
export async function designPNG(design: Design, view: View | 'both' = 'both'): Promise<Blob> {
  const svg = renderToStaticMarkup(<DesignSheet design={design} view={view} />);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const layout = sheetLayout(design, view);
    const canvas = document.createElement('canvas');
    canvas.width = layout.width * 2;
    canvas.height = layout.height * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image export is unavailable on this device.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('The PNG could not be created.'))),
        'image/png',
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
