// Bake the rotation into the file pixels: previews, saved designs and WhatsApp
// attachments must all use the same orientation, not just a CSS transform.
export async function rotateImage(source: File, quarterTurns: number): Promise<File> {
  const turns = ((quarterTurns % 4) + 4) % 4;
  if (!Number.isInteger(turns)) throw new Error('Choose a whole quarter turn.');
  if (!turns) return source;
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(source, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This design could not be rotated. Try again or choose another image.');
  }
  try {
    if (image.width * image.height > 40_000_000)
      throw new Error('This design is too large to rotate. Choose a smaller image.');
    const canvas = document.createElement('canvas');
    canvas.width = turns % 2 ? image.height : image.width;
    canvas.height = turns % 2 ? image.width : image.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image rotation is unavailable. Please try again.');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((turns * Math.PI) / 2);
    ctx.drawImage(image, -image.width / 2, -image.height / 2);
    const type = source.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
    if (!blob || blob.size > 8 * 1024 * 1024)
      throw new Error('This design could not be rotated. Choose a smaller image.');
    return new File([blob], source.name, { type });
  } finally {
    image.close();
  }
}
