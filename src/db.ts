// LEGACY DATA ADAPTER: not imported by the notebook UI. Retained for explicit export/migration only.
import { openDB, type IDBPDatabase } from 'idb';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDocsFromServer,
  query,
  orderBy,
  startAfter,
  limit,
  setDoc,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type Firestore,
} from 'firebase/firestore';
import { seed } from './seed';
import { nativeAndroid } from './native';
import type { Collection, Data, Entity, Customer } from './types';
export const collections: Collection[] = [
  'customers',
  'measurements',
  'orders',
  'tailors',
  'settings',
];
const env = import.meta.env;
export const localOnly = env.VITE_LOCAL_ONLY === 'true' || nativeAndroid();
export const firebaseConfigured =
  !localOnly &&
  Boolean(
    env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID && env.VITE_FIREBASE_AUTH_DOMAIN,
  );
const app = firebaseConfigured
  ? initializeApp({
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    })
  : null;
export const auth = app ? getAuth(app) : null;
const cloud: Firestore | null = app ? getFirestore(app) : null;
const workspace = env.VITE_FIREBASE_WORKSPACE_ID || 'kotalabs';
export const login = (email: string, password: string) =>
  signInWithEmailAndPassword(auth!, email, password);
export const logout = () => signOut(auth!);
export const observeAuth = (cb: (u: User | null) => void) =>
  auth ? onAuthStateChanged(auth, cb) : () => {};
let local: IDBPDatabase;
let mode = 'demo';
export async function openLocal(user?: string) {
  mode = localOnly ? 'local-device' : user || 'demo';
  local = await openDB(`kotalabs-${workspace}-${mode}`, 2, {
    upgrade(db, oldVersion, _, tx) {
      if (oldVersion < 1) {
        for (const name of collections) db.createObjectStore(name, { keyPath: 'id' });
        db.createObjectStore('queue', { keyPath: 'key' });
        db.createObjectStore('meta');
        db.createObjectStore('bills', { keyPath: 'id' });
      }
      if (oldVersion < 2)
        tx.objectStore('customers').createIndex('phone', 'phone', { unique: true });
    },
  });
  if (mode === 'demo' && !(await local.get('meta', 'seeded'))) {
    const data = seed();
    const tx = local.transaction([...collections, 'meta'], 'readwrite');
    for (const c of collections) for (const entity of data[c]) await tx.objectStore(c).put(entity);
    await tx.objectStore('meta').put(true, 'seeded');
    await tx.done;
  }
}
export async function loadData(): Promise<Data> {
  const values = await Promise.all(collections.map((c) => local.getAll(c)));
  return Object.fromEntries(
    collections.map((c, i) => [c, values[i].filter((e) => !e.deleted)]),
  ) as unknown as Data;
}
export async function saveEntity(c: Collection, entity: Entity) {
  const tx = local.transaction([c, 'queue'], 'readwrite');
  const writes: Promise<unknown>[] = [tx.objectStore(c).put(entity)];
  if (mode !== 'demo' && !localOnly)
    writes.push(tx.objectStore('queue').put({ key: `${c}/${entity.id}`, c, entity }));
  await Promise.all([...writes, tx.done]);
}
export async function saveBatch(items: { c: Collection; entity: Entity }[]) {
  const tx = local.transaction([...collections, 'queue'], 'readwrite');
  const writes: Promise<unknown>[] = [];
  for (const { c, entity } of items) {
    writes.push(tx.objectStore(c).put(entity));
    if (mode !== 'demo' && !localOnly)
      writes.push(tx.objectStore('queue').put({ key: `${c}/${entity.id}`, c, entity }));
  }
  await Promise.all([...writes, tx.done]);
}
export const pendingCount = () => local.count('queue');
export async function syncCloud() {
  if (!cloud || mode === 'demo' || localOnly) return;
  const priority = ['customers', 'tailors', 'measurements', 'orders', 'settings'];
  const queue = (await local.getAll('queue')).sort(
    (a, b) => priority.indexOf(a.c) - priority.indexOf(b.c),
  );
  for (const item of queue) {
    const ref = doc(cloud, `workspaces/${workspace}/${item.c}/${item.entity.id}`);
    if (item.c === 'customers') {
      const c = item.entity as Customer;
      await runTransaction(cloud, async (tx) => {
        const phoneRef = doc(cloud!, `workspaces/${workspace}/phones/${c.phone}`);
        const [claim, existing] = await Promise.all([tx.get(phoneRef), tx.get(ref)]);
        if (claim.exists() && claim.data().customerId !== c.id)
          throw new Error(
            `Phone ${c.phone} is already registered. Export the pending record and resolve it before syncing.`,
          );
        if (existing.exists() && existing.data().phone !== c.phone)
          tx.delete(doc(cloud!, `workspaces/${workspace}/phones/${existing.data().phone}`));
        tx.set(phoneRef, { customerId: c.id });
        tx.set(ref, { ...c, syncedAt: serverTimestamp() });
      });
    } else await setDoc(ref, { ...item.entity, syncedAt: serverTimestamp() });
    // Don't remove a newer edit made during a request.
    const tx = local.transaction('queue', 'readwrite');
    const latest = await tx.store.get(item.key);
    if (latest?.entity.updatedAt === item.entity.updatedAt) await tx.store.delete(item.key);
    await tx.done;
  }
  // Incremental cursor by timestamp and document ID; pages keep requests bounded.
  for (const c of collections) {
    let cursor = (await local.get('meta', `cursor-v2-${c}`)) as
      [number, number, string] | undefined;
    for (;;) {
      const root = collection(cloud, `workspaces/${workspace}/${c}`);
      const q = cursor
        ? query(
            root,
            orderBy('syncedAt'),
            orderBy('__name__'),
            startAfter(new Timestamp(cursor[0], cursor[1]), cursor[2]),
            limit(250),
          )
        : query(root, orderBy('syncedAt'), orderBy('__name__'), limit(250));
      const page = await getDocsFromServer(q);
      if (page.empty) break;
      const tx = local.transaction([c, 'queue', 'meta'], 'readwrite');
      for (const snapshot of page.docs) {
        const { syncedAt: _, ...value } = snapshot.data();
        const entity = value as Entity;
        if (!(await tx.objectStore('queue').get(`${c}/${snapshot.id}`)))
          await tx.objectStore(c).put(entity);
      }
      const last = page.docs.at(-1)!;
      const timestamp = last.data().syncedAt as Timestamp;
      cursor = [timestamp.seconds, timestamp.nanoseconds, last.id];
      await tx.objectStore('meta').put(cursor, `cursor-v2-${c}`);
      await tx.done;
      if (page.size < 250) break;
    }
  }
}
export async function saveBill(blob: Blob) {
  const id = crypto.randomUUID();
  await local.put('bills', { id, blob, createdAt: new Date().toISOString() });
  return id;
}
export const getBills = () =>
  local.getAll('bills') as Promise<{ id: string; blob: Blob; createdAt: string }[]>;
export const getBill = (id: string) =>
  local.get('bills', id) as Promise<{ id: string; blob: Blob } | undefined>;
export async function importBills(bills: { id: string; blob: Blob; createdAt: string }[]) {
  const tx = local.transaction('bills', 'readwrite');
  for (const b of bills) await tx.store.put(b);
  await tx.done;
}
export async function resetDemo() {
  if (mode !== 'demo' && !localOnly) throw new Error('Only the demo workspace can be reset.');
  await local.close();
  await new Promise<void>((resolve, reject) => {
    const r = indexedDB.deleteDatabase(`kotalabs-${workspace}-demo`);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
  });
  await openLocal();
}
