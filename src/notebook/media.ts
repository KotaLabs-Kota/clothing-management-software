import { nativeAndroid, shareNotebookFiles, exportNativeFile } from '../native';
export function saveFile(blob: Blob, name: string) {
  if (nativeAndroid()) {
    void exportNativeFile(blob, name).catch(() =>
      alert('The save sheet could not open. Please try again.'),
    );
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export async function shareFiles(files: File[], text: string) {
  if (nativeAndroid()) {
    await shareNotebookFiles(files, text);
    return;
  }
  if (!navigator.share || !navigator.canShare?.({ files }))
    throw new Error(
      'This browser cannot share these attachments together. Share the text first, then use the separate attachment buttons below.',
    );
  await navigator.share({ files, text, title: 'KotaLabs' });
}
export async function shareText(text: string) {
  if (nativeAndroid()) {
    await shareNotebookFiles([], text);
    return;
  }
  if (navigator.share) {
    await navigator.share({ text, title: 'KotaLabs order' });
    return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
}
export async function preparePhoto(file: File): Promise<Blob> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('Choose a JPG, PNG or WebP photograph.');
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a photograph smaller than 20 MB.');
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This photograph could not be opened. Choose another image.');
  }
  try {
    if (image.width * image.height > 40_000_000)
      throw new Error(
        'Photograph resolution is too large. Use your camera’s normal photo setting.',
      );
    const scale = Math.min(1, 2400 / Math.max(image.width, image.height)),
      canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Photo preview unavailable.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    let blob: Blob | null = null;
    for (const quality of [0.9, 0.82, 0.74, 0.66]) {
      blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality),
      );
      if (blob && blob.size <= 500 * 1024) break;
    }
    if (!blob || blob.size > 8 * 1024 * 1024)
      throw new Error(
        'The photograph is still too large. Please crop it in your gallery and try again.',
      );
    return blob;
  } finally {
    image.close();
  }
}
