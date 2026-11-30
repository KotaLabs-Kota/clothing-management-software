import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cachedRead,
  cacheKey,
  checkAccess,
  DATA_TTL,
  invalidateAfterWrite,
  PHOTO_TTL,
  queryClient,
  readOptions,
  seedPhoto,
  setAccessVerifier,
  setCacheOwner,
} from './cache';
const allowed = { is_admin: false, paused: false, media_verified: true, changed_at: 'one' };
const entries = async () => (await openDB('kotalabs-private-cache-v1', 1)).getAll('entries');
beforeEach(() => {
  setCacheOwner(null);
  setCacheOwner('owner-a');
  setAccessVerifier(vi.fn(async () => allowed));
});
afterEach(() => {
  vi.useRealTimers();
  setCacheOwner(null);
});
describe('private query cache', () => {
  it('deduplicates concurrent requests and cached revisits', async () => {
    const load = vi.fn(async () => ({ name: 'Sensitive customer' }));
    const [a, b] = await Promise.all([
      cachedRead(['customers'], load),
      cachedRead(['customers'], load),
    ]);
    expect(a).toEqual(b);
    await cachedRead(['customers'], load);
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('evicts data at its TTL and refetches instead of extending old disk freshness', async () => {
    const load = vi.fn(async () => ({ version: load.mock.calls.length }));
    await cachedRead(['report'], load);
    await vi.waitFor(async () => expect((await entries()).length).toBeGreaterThan(0));
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + DATA_TTL - 1000);
    queryClient.removeQueries({ queryKey: cacheKey('report') });
    await cachedRead(['report'], load);
    expect(load).toHaveBeenCalledTimes(1);
    vi.spyOn(Date, 'now').mockReturnValue(now + DATA_TTL + 1000);
    await cachedRead(['report'], load);
    expect(load).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });
  it('stores encrypted snapshots only and restores a photo after memory eviction', async () => {
    const load = vi.fn(async () => new Blob(['private-photo-bytes'], { type: 'image/jpeg' }));
    await cachedRead(['photo', 'measurements', 'one'], load, PHOTO_TTL);
    await vi.waitFor(async () => expect((await entries()).length).toBeGreaterThan(0));
    const rows = await entries();
    expect(JSON.stringify(rows)).not.toContain('private-photo-bytes');
    expect(new TextDecoder().decode(rows[0].bytes)).not.toContain('private-photo-bytes');
    expect(rows[0].id).not.toContain('owner-a');
    queryClient.removeQueries({ queryKey: cacheKey('photo') });
    const photo = await cachedRead(['photo', 'measurements', 'one'], load, PHOTO_TTL);
    expect(await photo.text()).toBe('private-photo-bytes');
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('invalidates persisted data after writes, while reusing immutable photos', async () => {
    const load = vi.fn(async () => ({ version: load.mock.calls.length }));
    await cachedRead(['history', 'orders', 'one', 0], load);
    seedPhoto('photo-one', 'measurements', new Blob(['photo'], { type: 'image/jpeg' }));
    await vi.waitFor(async () => expect((await entries()).length).toBe(2));
    invalidateAfterWrite([['history', 'orders', 'one']]);
    await cachedRead(['history', 'orders', 'one', 0], load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(queryClient.getQueryData(cacheKey('photo', 'measurements', 'photo-one'))).toBeInstanceOf(
      Blob,
    );
  });
  it('prevents cached access after pause and removes customer data', async () => {
    const load = vi.fn(async () => 'private');
    await cachedRead(['customers'], load);
    setAccessVerifier(async () => ({ ...allowed, paused: true, pause_reason: 'Stopped' }));
    await checkAccess(true);
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    await expect(cachedRead(['customers'], load)).rejects.toThrow('paused');
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('fails closed on verification error, and isolates sign-out/account switching', async () => {
    await cachedRead(['customers'], async () => 'account-a');
    setAccessVerifier(async () => {
      throw new Error('Network unavailable');
    });
    await expect(checkAccess(true)).rejects.toThrow('Network unavailable');
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    setCacheOwner(null);
    await expect(cachedRead(['customers'], async () => 'bad')).rejects.toThrow('sign in');
    setCacheOwner('owner-b');
    setAccessVerifier(async () => allowed);
    expect(await cachedRead(['customers'], async () => 'account-b')).toBe('account-b');
  });
  it('does not resurrect in-flight responses from a signed-out session', async () => {
    let finish!: (value: string) => void;
    const pending = queryClient.fetchQuery(
      readOptions(
        ['customer', 'id'],
        () =>
          new Promise<string>((resolve) => {
            finish = resolve;
          }),
      ),
    );
    const rejected = expect(pending).rejects.toBeDefined();
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    setCacheOwner(null);
    finish('private');
    await rejected;
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });
  it('retries a failed read on explicit request without caching the failure', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('Server unavailable'))
      .mockResolvedValue('recovered');
    await expect(cachedRead(['customers'], load)).rejects.toThrow('Server unavailable');
    expect(await cachedRead(['customers'], load)).toBe('recovered');
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('blocks fresh cached content while offline', async () => {
    await cachedRead(['customers'], async () => 'private');
    vi.stubGlobal('navigator', { onLine: false });
    try {
      await expect(cachedRead(['customers'], async () => 'bad')).rejects.toThrow(
        'Connect to the internet',
      );
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('still returns server data when encrypted persistence fails', async () => {
    const encrypt = vi
      .spyOn(crypto.subtle, 'encrypt')
      .mockRejectedValue(new Error('Storage unavailable'));
    try {
      expect(
        await cachedRead(['customers'], async () => ({ name: 'Returned from server' })),
      ).toEqual({ name: 'Returned from server' });
    } finally {
      encrypt.mockRestore();
    }
  });
  it('bounds unobserved query entries during a long session', async () => {
    for (let n = 0; n < 210; n++) await cachedRead(['customer', n], async () => n);
    expect(queryClient.getQueryCache().getAll().length).toBeLessThanOrEqual(200);
  });
});
