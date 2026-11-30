import JSZip from 'jszip';

/** Owner-facing files are packaged documents, never source code to edit by hand. */
export async function packShopFile(value: unknown, entry: string): Promise<Blob> {
  return new JSZip().file(entry, JSON.stringify(value)).generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

export async function readShopFile(file: Blob, entry: string, limit: number): Promise<unknown> {
  if (file.size > limit)
    throw new Error('This file is too large. Please choose a smaller KotaLabs file.');
  try {
    const signature = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    if (signature[0] !== 0x50 || signature[1] !== 0x4b) {
      // Keep older backups working without exposing their technical format in the UI.
      return JSON.parse(await file.text());
    }
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    if (Object.keys(zip.files).length > 3) throw new Error('Unexpected package contents');
    const item = zip.file(entry);
    if (!item) throw new Error('Wrong package type');
    // Stop decompression at the limit, including highly compressed malicious files.
    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      const chunks: Uint8Array[] = [];
      let size = 0,
        failed = false;
      // JSZip exposes this browser stream API but omits it from ZipObject's types.
      const stream = (
        item as typeof item & {
          internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>;
        }
      ).internalStream('uint8array');
      stream
        .on('data', (chunk: Uint8Array) => {
          if (failed) return;
          size += chunk.length;
          if (size > limit) {
            failed = true;
            stream.pause();
            reject(new Error('Expanded file is too large'));
            return;
          }
          chunks.push(chunk);
        })
        .on('error', reject)
        .on('end', () => {
          if (failed) return;
          const output = new Uint8Array(size);
          let offset = 0;
          for (const chunk of chunks) {
            output.set(chunk, offset);
            offset += chunk.length;
          }
          resolve(output);
        })
        .resume();
    });
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error(
      'This file could not be opened. Choose a saved KotaLabs file; there is no need to open or edit it yourself.',
    );
  }
}
