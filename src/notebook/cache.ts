import { QueryClient, queryOptions, type QueryKey } from '@tanstack/react-query';
import { openDB } from 'idb';

// Private caches are application-managed, never public HTTP/service-worker caches.
export const DATA_TTL = 2 * 60_000;
export const PHOTO_TTL = 60 * 60_000;
export const ACCESS_TTL = 15_000;
export const DISK_LIMIT = 64 * 1024 * 1024;
const MEMORY_PHOTOS = 12 * 1024 * 1024;
export type Access = {
  is_admin: boolean;
  paused: boolean;
  media_verified: boolean;
  changed_at: string;
  pause_reason?: string | null;
};
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: DATA_TTL,
      gcTime: 10 * 60_000,
      retry: false,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      refetchInterval: false,
      networkMode: 'always',
    },
    mutations: { retry: false },
  },
});
let owner: string | null = null;
let ownerInitialized = false;
let generation = 0;
let revision = 0;
const expirations = new Map<string, number>();
let access: Access | undefined;
let accessAt = 0;
let verifying: Promise<Access> | undefined;
let verifier: (() => Promise<Access>) | undefined;
let session = '';
let encryptionKey: Promise<CryptoKey> | undefined;
let diskQueue: Promise<unknown> = Promise.resolve();
let databasePromise: ReturnType<typeof openDB> | undefined;
const db = () =>
  (databasePromise ||= openDB('kotalabs-private-cache-v1', 1, {
    upgrade(database) {
      database.createObjectStore('entries', { keyPath: 'id' });
      database.createObjectStore('metadata', { keyPath: 'id' });
    },
  }));
function disk<T>(operation: () => Promise<T>): Promise<T | undefined> {
  const next = diskQueue.then(operation).catch(() => undefined);
  diskQueue = next;
  return next;
}
function announce() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('notebook-access'));
}
export function cacheOwner() {
  return owner;
}
export function currentAccess() {
  return access;
}
export function cacheKey(...parts: unknown[]) {
  return ['notebook', owner || 'signed-out', ...parts];
}
export function clearPrivateCache() {
  generation++;
  revision++;
  expirations.clear();
  session = crypto.randomUUID();
  // The key is intentionally never persisted. Reload/sign-out makes old ciphertext unusable.
  encryptionKey = undefined;
  void queryClient.cancelQueries();
  queryClient.clear();
  void disk(async () => {
    const database = await db();
    const tx = database.transaction(['entries', 'metadata'], 'readwrite');
    await tx.objectStore('entries').clear();
    await tx.objectStore('metadata').clear();
    await tx.done;
  });
}
export function rejectCachedAccess() {
  access = undefined;
  accessAt = 0;
  clearPrivateCache();
  announce();
}
export function cacheIsFresh(queryKey: QueryKey, updatedAt: number) {
  return Date.now() < (expirations.get(JSON.stringify(queryKey)) ?? updatedAt + DATA_TTL);
}
export function setCacheOwner(next: string | null) {
  if (next === owner && ownerInitialized) return;
  ownerInitialized = true;
  owner = next;
  access = undefined;
  accessAt = 0;
  verifying = undefined;
  clearPrivateCache();
}
export function setAccessVerifier(next: () => Promise<Access>) {
  verifier = next;
}
export async function checkAccess(force = false): Promise<Access> {
  if (!owner) throw new Error('Please sign in again.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    access = undefined;
    accessAt = 0;
    clearPrivateCache();
    announce();
    throw new Error('Connect to the internet to verify shop access.');
  }
  if (!force && access && Date.now() - accessAt < ACCESS_TTL) return access;
  if (verifying) return verifying;
  const identity = owner,
    epoch = generation;
  const promise = (async () => {
    try {
      if (!verifier) throw new Error('Access verification unavailable.');
      const next = await verifier();
      if (owner !== identity || generation !== epoch) throw new Error('Shop session changed.');
      if (!next || typeof next.paused !== 'boolean' || typeof next.is_admin !== 'boolean')
        throw new Error('Access settings could not be verified.');
      const previous = access;
      if (next.paused || next.is_admin) {
        if (!previous || (!previous.paused && !previous.is_admin)) clearPrivateCache();
      } else if (previous && previous.changed_at !== next.changed_at) {
        clearPrivateCache();
      }
      access = next;
      accessAt = Date.now();
      announce();
      return next;
    } catch (error) {
      if (owner === identity && generation === epoch) {
        access = undefined;
        accessAt = 0;
        clearPrivateCache();
        announce();
      }
      throw error;
    }
  })();
  verifying = promise;
  try {
    return await promise;
  } finally {
    if (verifying === promise) verifying = undefined;
  }
}
export async function requireShopAccess() {
  const result = await checkAccess();
  if (result.paused || result.is_admin) throw new Error('Shop access is paused or read-only.');
}
function key() {
  return (encryptionKey ||= crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]));
}
async function diskId(queryKey: QueryKey) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(session + JSON.stringify(queryKey)),
  );
  return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('');
}
async function readDisk<T>(queryKey: QueryKey): Promise<T | undefined> {
  if (!encryptionKey) return;
  const stamp = session;
  const id = await diskId(queryKey),
    secret = await key();
  return disk(async () => {
    const database = await db(),
      row = await database.get('entries', id);
    if (!row || stamp !== session) return;
    if (row.expires <= Date.now()) {
      await database.delete('entries', id);
      return;
    }
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: row.iv }, secret, row.bytes);
      const meta = await database.get('metadata', id);
      if (meta) await database.put('metadata', { ...meta, used: Date.now() });
      expirations.set(JSON.stringify(queryKey), row.expires);
      return (
        row.mime
          ? new Blob([plain], { type: row.mime })
          : JSON.parse(new TextDecoder().decode(plain))
      ) as T;
    } catch {
      await database.delete('entries', id);
      return;
    }
  });
}
async function writeDisk(
  queryKey: QueryKey,
  value: unknown,
  ttl: number,
  stamp: string,
  version: number,
) {
  try {
    if (stamp !== session || version !== revision) return;
    const id = await diskId(queryKey),
      secret = await key();
    const mime = value instanceof Blob ? value.type : '';
    const plain =
      value instanceof Blob
        ? await value.arrayBuffer()
        : new TextEncoder().encode(JSON.stringify(value));
    if (plain.byteLength > 8 * 1024 * 1024) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, secret, plain);
    await disk(async () => {
      if (stamp !== session || version !== revision) return;
      const database = await db(),
        now = Date.now();
      const tx = database.transaction(['entries', 'metadata'], 'readwrite');
      const records = tx.objectStore('entries'),
        metadata = tx.objectStore('metadata');
      let rows = (await metadata.getAll()).filter((row) => row.id !== id);
      for (const row of rows.filter((row) => row.expires <= now)) {
        await records.delete(row.id);
        await metadata.delete(row.id);
      }
      rows = rows.filter((row) => row.expires > now).sort((a, b) => a.used - b.used);
      let size = rows.reduce((sum, row) => sum + row.size, bytes.byteLength);
      while (rows.length >= 199 || size > DISK_LIMIT) {
        const row = rows.shift();
        if (!row) break;
        await records.delete(row.id);
        await metadata.delete(row.id);
        size -= row.size;
      }
      const expires = expirations.get(JSON.stringify(queryKey)) || now + ttl;
      await records.put({ id, bytes, iv, mime, expires });
      await metadata.put({ id, family: queryKey[2], expires, used: now, size: bytes.byteLength });
      await tx.done;
    });
  } catch {
    /* Quota/private-mode/crypto failure must never prevent a server read/save. */
  }
}
export function readOptions<T>(parts: unknown[], load: () => Promise<T>, ttl = DATA_TTL) {
  const identity = owner;
  const queryKey = cacheKey(...parts);
  return queryOptions({
    queryKey,
    staleTime: (query) =>
      Math.max(
        0,
        (expirations.get(JSON.stringify(queryKey)) ?? query.state.dataUpdatedAt + ttl) -
          query.state.dataUpdatedAt,
      ),
    gcTime: parts[0] === 'photo' ? 60_000 : 10 * 60_000,
    queryFn: async () => {
      if (identity !== owner) throw new Error('Shop session changed.');
      await requireShopAccess();
      if (identity !== owner) throw new Error('Shop session changed.');
      const epoch = generation,
        stamp = session,
        version = revision;
      let stored = await readDisk<T>(queryKey).catch(() => undefined);
      if (revision !== version) stored = undefined;
      if (generation !== epoch) throw new Error('Shop session changed.');
      const value = stored === undefined ? await load() : stored;
      if (generation !== epoch) throw new Error('Shop session changed.');
      if (stored === undefined) {
        expirations.set(JSON.stringify(queryKey), Date.now() + ttl);
        void writeDisk(queryKey, value, ttl, stamp, version);
      }
      return value;
    },
  });
}
export async function cachedRead<T>(parts: unknown[], load: () => Promise<T>, ttl = DATA_TTL) {
  // fetchQuery alone can return a fresh value without invoking queryFn: check the lease first.
  await requireShopAccess();
  const result = await queryClient.fetchQuery(readOptions(parts, load, ttl));
  trimMemory();
  return result;
}
function trimMemory() {
  const queries = queryClient
    .getQueryCache()
    .getAll()
    .sort((a, b) => a.state.dataUpdatedAt - b.state.dataUpdatedAt);
  let photos = queries.reduce(
    (sum, q) => sum + (q.state.data instanceof Blob ? q.state.data.size : 0),
    0,
  );
  let count = queries.length;
  for (const query of queries) {
    if (query.getObserversCount() || query.state.fetchStatus === 'fetching') continue;
    if (count > 200 || (photos > MEMORY_PHOTOS && query.state.data instanceof Blob)) {
      if (query.state.data instanceof Blob) photos -= query.state.data.size;
      queryClient.removeQueries({ queryKey: query.queryKey, exact: true });
      count--;
    }
  }
}
// Invalidating also removes encrypted snapshots: a stale disk entry must never undo a mutation.
async function clearSnapshots() {
  await disk(async () => {
    const database = await db();
    const tx = database.transaction(['entries', 'metadata'], 'readwrite');
    for (const row of await tx.objectStore('metadata').getAll()) {
      if (row.family !== 'photo') {
        await tx.objectStore('entries').delete(row.id);
        await tx.objectStore('metadata').delete(row.id);
      }
    }
    await tx.done;
  });
}
export async function invalidate(parts: unknown[]) {
  revision++;
  await queryClient.cancelQueries({ queryKey: cacheKey(...parts) });
  await clearSnapshots();
  await queryClient.invalidateQueries({ queryKey: cacheKey(...parts) });
}
export function seed(parts: unknown[], value: unknown) {
  expirations.delete(JSON.stringify(cacheKey(...parts)));
  queryClient.setQueryData(cacheKey(...parts), value);
}
export function seedPhoto(id: string, kind: 'measurements' | 'designs', blob: Blob) {
  const parts = ['photo', kind, id],
    queryKey = cacheKey(...parts);
  expirations.set(JSON.stringify(queryKey), Date.now() + PHOTO_TTL);
  queryClient.setQueryData(queryKey, blob);
  void writeDisk(queryKey, blob, PHOTO_TTL, session, revision);
}
export function invalidateAfterWrite(parts: unknown[][]) {
  revision++;
  // Invalidate synchronously before a navigation can reuse the old value.
  for (const part of parts) {
    void queryClient.cancelQueries({ queryKey: cacheKey(...part) });
    void queryClient.invalidateQueries({ queryKey: cacheKey(...part), refetchType: 'none' });
  }
  void clearSnapshots().then(() => {
    for (const part of parts)
      void queryClient.refetchQueries(
        { queryKey: cacheKey(...part), type: 'active' },
        { cancelRefetch: false },
      );
  });
  channel?.postMessage({ type: 'changed', owner });
}
const channel =
  typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('kotalabs-cache-v1');
if (channel) {
  channel.onmessage = (event) => {
    if (!owner || event.data?.owner !== owner || event.data?.type !== 'changed') return;
    void invalidate([]);
  };
}

queryClient.getQueryCache().subscribe((event) => {
  if (event.type === 'removed') expirations.delete(JSON.stringify(event.query.queryKey));
  if (event.type === 'updated' && event.action.type === 'success') queueMicrotask(trimMemory);
});
