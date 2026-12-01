import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
const db = new PGlite();
const A = '11111111-1111-4111-8111-111111111111',
  B = '22222222-2222-4222-8222-222222222222',
  M = '33333333-3333-4333-8333-333333333333',
  O = '44444444-4444-4444-8444-444444444444',
  BI = '55555555-5555-4555-8555-555555555555';
let customer: string, other: string;
async function actor(uid: string) {
  await db.exec(
    `reset role;select set_config('request.jwt.claim.sub','${uid}',false);set role authenticated;`,
  );
}
beforeAll(async () => {
  await db.exec(
    `create schema auth;create role authenticated;create role anon;create role service_role bypassrls;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;insert into auth.users values('${A}'),('${B}');`,
  );
  await db.exec(
    readFileSync('supabase/migrations/20261130122255_notebook_initial_schema.sql', 'utf8'),
  );
  await db.exec(
    readFileSync('supabase/migrations/20261201092825_notebook_one_bill_per_order.sql', 'utf8'),
  );
  await actor(A);
  customer = (
    await db.query<{ id: string }>(
      `insert into public.customers(name,phone) values('Priya','9876543210') returning id`,
    )
  ).rows[0].id;
  await actor(B);
  other = (
    await db.query<{ id: string }>(
      `insert into public.customers(name,phone) values('Other owner','9876543210') returning id`,
    )
  ).rows[0].id;
  await db.exec('reset role');
  await db.query(
    `insert into public.measurements(id,owner_id,customer_id,image_key,measurement_date,content_hash,upload_state) values($1,$2,$3,$4,'2026-11-28',$5,'ready')`,
    [M, A, customer, `${A}/${customer}/2026-11-28/${M}.jpg`, 'a'.repeat(64)],
  );
}, 30000);
afterAll(() => db.close());
describe('real PostgreSQL migration and owner policies', () => {
  it('isolates owners and rejects unauthenticated reads', async () => {
    await actor(A);
    expect((await db.query('select * from customers')).rows).toHaveLength(1);
    await db.exec('reset role;set role anon');
    await expect(db.query('select * from customers')).rejects.toThrow(/permission denied/);
  });
  it('prevents duplicate phones within an owner, but not across owners', async () => {
    await actor(A);
    await expect(
      db.query(`insert into customers(name,phone) values('Duplicate','9876543210')`),
    ).rejects.toThrow(/unique/);
    expect((await db.query('select * from customers')).rows).toHaveLength(1);
  });
  it('does not allow owner spoofing or hard deletion', async () => {
    await actor(A);
    await expect(
      db.query(`update customers set owner_id=$1 where id=$2`, [B, customer]),
    ).rejects.toThrow(/permission denied/);
    await expect(db.query('delete from customers')).rejects.toThrow(/permission denied/);
    await db.query('update customers set name=$1 where id=$2', ['Hijacked', other]);
    await actor(B);
    expect((await db.query<{ name: string }>('select name from customers')).rows[0].name).toBe(
      'Other owner',
    );
  });
  it('keeps measurement history read-only for clients and private to the owner', async () => {
    await actor(B);
    expect((await db.query('select * from measurements')).rows).toHaveLength(0);
    await actor(A);
    expect((await db.query('select * from measurements')).rows).toHaveLength(1);
    await expect(db.query(`update measurements set notes='overwrite'`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(db.query('delete from measurements')).rejects.toThrow(/permission denied/);
  });
  it('saves orders idempotently and rejects cross-customer references', async () => {
    await actor(A);
    const args = [O, customer, M, '2026-11-28', 'Keep loose'];
    await db.query('select save_notebook_order($1,$2,$3,$4,$5)', args);
    await db.query('select save_notebook_order($1,$2,$3,$4,$5)', args);
    expect((await db.query('select * from orders')).rows).toHaveLength(1);
    await expect(
      db.query('select save_notebook_order($1,$2,$3,$4,$5)', [
        crypto.randomUUID(),
        other,
        M,
        '2026-11-28',
        '',
      ]),
    ).rejects.toThrow(/Customer not available/);
    await expect(
      db.query('select save_notebook_order($1,$2,$3,$4,$5)', [...args.slice(0, 4), 'Changed']),
    ).rejects.toThrow(/different details/);
  });
  it('calculates money on the server and writes bill/items atomically', async () => {
    await actor(A);
    const items = JSON.stringify([
      { description: 'Stitching', amount: 50000 },
      { description: 'Other', amount: 10000 },
    ]);
    const args = [BI, customer, O, '2026-11-28', items, 5000, 20000];
    await db.query('select save_notebook_bill($1,$2,$3,$4,$5,$6,$7)', args);
    await db.query('select save_notebook_bill($1,$2,$3,$4,$5,$6,$7)', args);
    const bill = (
      await db.query<{ total_amount: number; balance_amount: number }>('select * from bills')
    ).rows[0];
    expect(Number(bill.total_amount)).toBe(55000);
    expect(Number(bill.balance_amount)).toBe(35000);
    expect((await db.query('select * from bill_items')).rows).toHaveLength(2);
    await expect(
      db.query('select save_notebook_bill($1,$2,$3,$4,$5,$6,$7)', [
        crypto.randomUUID(),
        customer,
        null,
        '2026-11-28',
        items,
        999999,
        0,
      ]),
    ).rejects.toThrow();
    expect((await db.query('select * from bills')).rows).toHaveLength(1);
    await expect(
      db.query('select save_notebook_bill($1,$2,$3,$4,$5,$6,$7)', [
        crypto.randomUUID(),
        customer,
        null,
        '2026-11-28',
        null,
        0,
        0,
      ]),
    ).rejects.toThrow();
  });
  it('rejects a second bill UUID for the same order without changing the first bill', async () => {
    await actor(A);
    await expect(
      db.query('select save_notebook_bill($1,$2,$3,$4,$5,$6,$7)', [
        crypto.randomUUID(),
        customer,
        O,
        '2026-11-28',
        JSON.stringify([{ description: 'Duplicate', amount: 1 }]),
        0,
        0,
      ]),
    ).rejects.toThrow(/already has a bill/);
    expect((await db.query('select * from bills')).rows).toHaveLength(1);
    expect((await db.query('select * from bill_items')).rows).toHaveLength(2);
  });
  it('still allows separate standalone bills and prevents direct access to the trigger function', async () => {
    await actor(A);
    await db.exec('begin');
    for (let n = 0; n < 2; n++)
      await db.query('select save_notebook_bill($1,$2,$3,$4,$5,$6,$7)', [
        crypto.randomUUID(),
        customer,
        null,
        '2026-11-28',
        JSON.stringify([{ description: 'Work', amount: 100 }]),
        0,
        0,
      ]);
    expect((await db.query('select * from bills')).rows).toHaveLength(3);
    await db.exec('rollback');
    const grant = (
      await db.query<{ allowed: boolean }>(
        "select has_function_privilege('authenticated','public.notebook_prevent_duplicate_order_bill()','execute') as allowed",
      )
    ).rows[0];
    expect(grant.allowed).toBe(false);
  });
  it('grants only the required photo Worker access even with automatic API grants disabled', async () => {
    await db.exec('reset role;set role service_role');
    expect((await db.query('select * from measurements')).rows).toHaveLength(1);
    await db.query("update measurements set upload_state='ready' where id=$1", [M]);
    await expect(db.query("update measurements set notes='overwrite'")).rejects.toThrow(
      /permission denied/,
    );
    await expect(db.query('delete from measurements')).rejects.toThrow(/permission denied/);
    await expect(db.query('select * from bills')).rejects.toThrow(/permission denied/);
    await expect(db.query("update customers set name='overwrite'")).rejects.toThrow(
      /permission denied/,
    );
    const privileges = (
      await db.query<{ can_insert: boolean; can_use_sequence: boolean }>(
        `select has_table_privilege('service_role','public.measurements','INSERT') as can_insert,
       has_sequence_privilege('anon','public.notebook_customer_code','USAGE') as can_use_sequence`,
      )
    ).rows[0];
    expect(privileges).toEqual({ can_insert: true, can_use_sequence: false });
  });
  it('retains history when a customer is explicitly archived', async () => {
    await actor(A);
    await db.query('update customers set deleted_at=now() where id=$1', [customer]);
    expect((await db.query('select * from measurements')).rows).toHaveLength(1);
    expect((await db.query('select * from bills')).rows).toHaveLength(1);
    await expect(
      db.query('select save_notebook_order($1,$2,$3,$4,$5)', [
        crypto.randomUUID(),
        customer,
        M,
        '2026-11-28',
        '',
      ]),
    ).rejects.toThrow(/Customer not available/);
  });
});
