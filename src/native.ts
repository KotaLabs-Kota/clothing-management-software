import { Capacitor } from '@capacitor/core';
export const nativeAndroid = () => Capacitor.getPlatform() === 'android';
async function asBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
export async function recognizeNativeBill(image: Blob) {
  const [{ Filesystem, Directory }, { TextRecognition, Script }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor-mlkit/text-recognition'),
  ]);
  const path = `kotalabs-ocr/${crypto.randomUUID()}.${image.type === 'image/png' ? 'png' : image.type === 'image/webp' ? 'webp' : 'jpg'}`;
  const { uri } = await Filesystem.writeFile({
    path,
    directory: Directory.Cache,
    data: await asBase64(image),
    recursive: true,
  });
  try {
    const result = await TextRecognition.processImage({ path: uri, script: Script.Latin });
    return result.text;
  } finally {
    await Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => {});
  }
}
export async function shareNativeDesign(image: Blob, text: string) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ]);
  const path = `kotalabs-share/design-${Date.now()}.png`;
  const { uri } = await Filesystem.writeFile({
    path,
    directory: Directory.Cache,
    data: await asBase64(image),
    recursive: true,
  });
  // Retain cache long enough for the receiving app to read its URI grant.
  await Share.share({
    title: 'KotaLabs · Customer order',
    text,
    files: [uri],
    dialogTitle: 'Send design and measurements to tailor',
  });
}
export async function exportNativeFile(blob: Blob, name: string) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ]);
  const path = `kotalabs-export/${Date.now()}-${name.replace(/[^a-zA-Z0-9._-]/g, '-')}`;
  const { uri } = await Filesystem.writeFile({
    path,
    directory: Directory.Cache,
    data: await asBase64(blob),
    recursive: true,
  });
  await Share.share({
    title: name,
    files: [uri],
    dialogTitle: 'Save or share your KotaLabs export',
  });
}
export async function cleanNativeShareCache() {
  if (!nativeAndroid()) return;
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  for (const folder of ['kotalabs-share', 'kotalabs-export'])
    try {
      const entries = await Filesystem.readdir({ path: folder, directory: Directory.Cache });
      for (const f of entries.files) {
        const stamp = Number(f.name.match(/(?:design-)?(\d{13})/)?.[1]);
        if (stamp && Date.now() - stamp > 86400000)
          await Filesystem.deleteFile({ path: `${folder}/${f.name}`, directory: Directory.Cache });
      }
    } catch {
      /* No cache yet. */
    }
}

/** Arbitrary-recipient order/bill sharing. Never treats opening the chooser as delivery. */
export async function shareNotebookFiles(files: File[], text: string) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ]);
  const uris: string[] = [];
  for (const file of files) {
    const path = `kotalabs-share/${Date.now()}-${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`;
    const { uri } = await Filesystem.writeFile({
      path,
      directory: Directory.Cache,
      data: await asBase64(file),
      recursive: true,
    });
    uris.push(uri);
  }
  await Share.share({
    title: 'KotaLabs',
    text,
    ...(uris.length ? { files: uris } : {}),
    dialogTitle: 'Choose WhatsApp and any contact',
  });
}
