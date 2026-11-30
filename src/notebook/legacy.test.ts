import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import JSZip from 'jszip';
import { legacyDatabases, legacyBackup } from './legacy';
test('older database export is read-only, includes tombstones/queue and original bill blobs, and never seeds', async () => {
  const name = 'kotalabs-recovery-test';
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('customers');
      r.result.createObjectStore('bills');
      r.result.createObjectStore('queue');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const tx = db.transaction(['customers', 'bills', 'queue'], 'readwrite');
  tx.objectStore('customers').put({ name: 'Original', deleted: true }, 'original');
  tx.objectStore('bills').put(
    { image: new Blob(['original bytes'], { type: 'image/jpeg' }) },
    'bill',
  );
  tx.objectStore('queue').put({ pending: true }, 'pending');
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  expect(await legacyDatabases()).toContain(name);
  const archive = await legacyBackup(name);
  const zip = await JSZip.loadAsync(await archive.arrayBuffer());
  const data = JSON.parse(await zip.file('legacy-records.data')!.async('string'));
  expect(data.stores.customers[0].value).toEqual({ name: 'Original', deleted: true });
  expect(data.stores.queue[0].value.pending).toBe(true);
  const ref = data.stores.bills[0].value.image;
  expect(await zip.file(ref.originalFile)!.async('string')).toBe('original bytes');
  const second = await JSZip.loadAsync(await (await legacyBackup(name)).arrayBuffer());
  expect(
    JSON.parse(await second.file('legacy-records.data')!.async('string')).stores.customers,
  ).toEqual(data.stores.customers);
  await expect(legacyBackup('kotalabs-absent-test')).rejects.toThrow('no longer exists');
  expect(await legacyDatabases()).not.toContain('kotalabs-absent-test');
  indexedDB.deleteDatabase(name);
});
