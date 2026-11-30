import JSZip from 'jszip';

/** Read-only recovery: never imports the old adapter, opens an absent DB, seeds, or mutates it. */
export async function legacyDatabases(): Promise<string[]> {
  if (!indexedDB.databases)
    throw new Error(
      'This browser cannot list older records. Use the original installed app to export them before upgrading.',
    );
  return (await indexedDB.databases())
    .map((d) => d.name || '')
    .filter((n) => n.startsWith('kotalabs-'))
    .sort();
}
const request = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
export async function legacyBackup(name: string): Promise<Blob> {
  if (!(await legacyDatabases()).includes(name))
    throw new Error('The selected older database no longer exists. Nothing was changed.');
  const opening = indexedDB.open(name);
  // A concurrent removal must not create a replacement database.
  opening.onupgradeneeded = () => opening.transaction?.abort();
  const db = await request(opening);
  try {
    const zip = new JSZip();
    let bytes = 0;
    async function encode(value: unknown): Promise<unknown> {
      if (value instanceof Blob) {
        bytes += value.size;
        if (bytes > 100 * 1024 * 1024)
          throw new Error(
            'Older photographs exceed the safe browser export size. Keep the original app and ask the administrator to export in batches. Nothing has been removed.',
          );
        const path = `original-files/${crypto.randomUUID()}`;
        zip.file(path, value);
        return { originalFile: path, mime: value.type, size: value.size };
      }
      if (Array.isArray(value)) return Promise.all(value.map(encode));
      if (value && typeof value === 'object') {
        if (value instanceof Date) return value.toISOString();
        return Object.fromEntries(
          await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await encode(v)])),
        );
      }
      return value;
    }
    const stores: Record<string, unknown> = {};
    for (const store of Array.from(db.objectStoreNames)) {
      const tx = db.transaction(store, 'readonly');
      const source = tx.objectStore(store);
      const [keys, values] = await Promise.all([
        request(source.getAllKeys()),
        request(source.getAll()),
      ]);
      stores[store] = await encode(values.map((value, i) => ({ key: keys[i], value })));
    }
    zip.file(
      'legacy-records.data',
      JSON.stringify({
        format: 'kotalabs-legacy-readonly-v1',
        database: name,
        exportedAt: new Date().toISOString(),
        stores,
      }),
    );
    zip.file(
      'READ-ME.txt',
      'Original records and original local bill photographs. This is a recovery archive, not an automatic Supabase import. Keep the original app/database until an administrator has verified every record and photograph. Do not edit these files by hand.',
    );
    return await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  } finally {
    db.close();
  }
}
