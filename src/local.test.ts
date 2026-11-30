import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { base } from './types';
vi.mock('./native', () => ({ nativeAndroid: () => true }));
let db: typeof import('./db');
beforeAll(async () => {
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'should-never-initialize');
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'should-never-initialize');
  vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', 'should-never-initialize');
  db = await import('./db');
  await db.openLocal();
});
afterAll(() => vi.unstubAllEnvs());
describe('local-only Android edition', () => {
  it('does not initialize cloud services even if a build has Firebase values', () => {
    expect(db.localOnly).toBe(true);
    expect(db.firebaseConfigured).toBe(false);
    expect(db.auth).toBeNull();
  });
  it('starts empty rather than using sample shop records', async () => {
    expect((await db.loadData()).customers).toEqual([]);
    expect((await db.loadData()).orders).toEqual([]);
  });
  it('saves real records locally without queuing future cloud uploads', async () => {
    await db.saveEntity('customers', {
      ...base('CUS'),
      name: 'Phone customer',
      phone: '9876543209',
      address: '',
      notes: '',
    });
    expect((await db.loadData()).customers).toHaveLength(1);
    expect(await db.pendingCount()).toBe(0);
  });
  it('retains records after reopening and keeps cloud sync a no-op', async () => {
    await db.openLocal();
    await db.syncCloud();
    expect((await db.loadData()).customers[0].name).toBe('Phone customer');
    expect(await db.pendingCount()).toBe(0);
  });
});
