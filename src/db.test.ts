import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { openLocal, loadData, saveEntity, saveBatch, pendingCount } from './db';
import { base } from './types';
describe('offline repository', () => {
  beforeAll(async () => await openLocal('test-staff'));
  it('does not seed fictional data in staff workspaces', async () => {
    expect((await loadData()).customers).toEqual([]);
  });
  it('atomically persists a customer and an outgoing sync operation', async () => {
    await saveEntity('customers', {
      ...base('CUS'),
      id: 'CUS-1',
      name: 'Test Customer',
      phone: '9876543210',
      address: '',
      notes: '',
    });
    expect((await loadData()).customers).toHaveLength(1);
    expect(await pendingCount()).toBe(1);
  });
  it('coalesces edits to one queued operation per record', async () => {
    const c = (await loadData()).customers[0];
    await saveEntity('customers', { ...c, name: 'Updated Customer' });
    expect(await pendingCount()).toBe(1);
    expect((await loadData()).customers[0].name).toBe('Updated Customer');
  });
  it('atomically rejects duplicate phones, including queued writes', async () => {
    const c = (await loadData()).customers[0];
    await expect(
      saveBatch([{ c: 'customers', entity: { ...c, id: 'CUS-DUPLICATE' } }]),
    ).rejects.toThrow();
    expect((await loadData()).customers).toHaveLength(1);
    expect(await pendingCount()).toBe(1);
  });
  it('keeps independent measurement versions', async () => {
    const m = {
      ...base('MSR'),
      id: 'MSR-1',
      customerId: 'CUS-1',
      garmentType: 'Shirt',
      unit: 'in' as const,
      date: '2026-11-28',
      fields: [{ label: 'Chest', required: true, value: '38' }],
      notes: '',
    };
    await saveBatch([
      { c: 'measurements', entity: m },
      {
        c: 'measurements',
        entity: {
          ...m,
          id: 'MSR-2',
          previousId: 'MSR-1',
          fields: [{ label: 'Chest', required: true, value: '39' }],
        },
      },
    ]);
    const d = await loadData();
    expect(d.measurements).toHaveLength(2);
    expect(d.measurements[0].fields[0].value).toBe('38');
  });
});
