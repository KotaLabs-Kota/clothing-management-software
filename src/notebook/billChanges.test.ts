import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, afterAll, expect, it } from 'vitest';
const db = new PGlite();
const A = '11111111-1111-4111-8111-111111111111',
  B = '22222222-2222-4222-8222-222222222222',
  ADMIN = '33333333-3333-4333-8333-333333333333';
const ID = '44444444-4444-4444-8444-444444444444',
  CHANGE = '55555555-5555-4555-8555-555555555555';
let customer: string, order: string;
async function actor(uid = A, role = 'authenticated') {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub','${uid}',false); set role ${role}`,
  );
}
const items = [{ description: 'Stitching', amount: 50000 }];
const more = [
  { description: 'Blouse', amount: 60000 },
  { description: 'Buttons', amount: 2000 },
];
async function create(id = ID) {
  return db.query<{ b: any }>(`select save_notebook_bill($1,$2,$3,'2026-11-28',$4,0,10000) as b`, [
    id,
    customer,
    order,
    JSON.stringify(items),
  ]);
}
async function edit(rows = more, revision = 1, change = CHANGE, discount = 2000, advance = 10000) {
  return db.query<{ b: any }>(`select update_notebook_bill($1,$2,$3,'2026-11-28',$4,$5,$6) as b`, [
    ID,
    revision,
    change,
    JSON.stringify(rows),
    discount,
    advance,
  ]);
}
async function remove(revision = 1) {
  return db.query(`select delete_notebook_bill($1,$2)`, [ID, revision]);
}
beforeAll(async () => {
  await db.exec(
    `create schema auth; create role authenticated; create role anon; create role service_role bypassrls; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth,public to authenticated,anon; grant execute on function auth.uid() to authenticated,anon; insert into auth.users values('${A}','a@test.example',now()),('${B}','b@test.example',now()),('${ADMIN}','admin@test.example',now());`,
  );
  for (const file of [
    '20261130122255_notebook_initial_schema.sql',
    '20261130161615_notebook_admin.sql',
    '20261130174520_notebook_order_designs.sql',
    '20261201092825_notebook_one_bill_per_order.sql',
    '20261205133030_notebook_expenses.sql',
    '20261205140000_notebook_bill_changes.sql',
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'));
  await db.exec(`insert into notebook_private.admins(user_id) values('${ADMIN}')`);
  await actor();
  customer = (
    await db.query<{ id: string }>(
      `insert into customers(name,phone) values('Owner','9876543210') returning id`,
    )
  ).rows[0].id;
  await actor(A, 'postgres');
  const photo = crypto.randomUUID();
  await db.query(
    `insert into measurements(id,owner_id,customer_id,image_key,measurement_date,content_hash,upload_state) values($1,$2,$3,$4,'2026-11-28',$5,'ready')`,
    [photo, A, customer, `${A}/${customer}/one.jpg`, 'a'.repeat(64)],
  );
  await actor();
  order = (
    await db.query<{ o: any }>(
      `select to_jsonb(save_notebook_order($1,$2,$3,'2026-11-28','Keep design')) as o`,
      [crypto.randomUUID(), customer, photo],
    )
  ).rows[0].o.id;
}, 30000);
beforeEach(async () => {
  await actor(A, 'postgres');
  await db.exec(
    'update notebook_private.control set paused=false; truncate bill_items,bills,notebook_private.deleted_bills;',
  );
  await actor();
  await create();
});
afterAll(() => db.close());
it('replaces the latest bill atomically, preserves identity/order, totals and retries once', async () => {
  const before = (await db.query<{ b: any }>('select to_jsonb(b) as b from bills b')).rows[0].b;
  const result = (await edit()).rows[0].b;
  expect(result).toMatchObject({
    id: ID,
    bill_number: before.bill_number,
    customer_id: customer,
    order_id: order,
    subtotal: 62000,
    total_amount: 60000,
    balance_amount: 50000,
    revision: 2,
  });
  expect(result.bill_items.map((i: any) => i.description)).toEqual(['Blouse', 'Buttons']);
  expect((await edit()).rows[0].b).toEqual(result);
  await expect(edit([{ description: 'Different retry', amount: 70000 }])).rejects.toThrow(
    'same details',
  );
  const income = (await db.query<{ f: any }>(`select notebook_finance('2026-11-01') as f`)).rows[0]
    .f.income;
  expect(income).toBe(60000);
  expect((await db.query('select * from bills')).rows).toHaveLength(1);
  await expect(create(crypto.randomUUID())).rejects.toThrow('already has a bill');
});
it('rejects stale edits and deletion, invalid amounts and more than ten items without partial changes', async () => {
  await expect(edit(Array.from({ length: 11 }, () => items[0]))).rejects.toThrow('1 and 10');
  await expect(edit([{ description: 'Bad', amount: -1 }])).rejects.toThrow('Invalid work');
  await expect(edit(more, 1, CHANGE, 999999)).rejects.toThrow('discount');
  await edit();
  await expect(edit(items, 1, crypto.randomUUID(), 0)).rejects.toThrow('another device');
  await expect(remove()).rejects.toThrow('another device');
  expect((await db.query('select * from bill_items')).rows).toHaveLength(2);
});
it('delete removes only the bill/items, permits rebilling, and blocks resurrection of its deleted ID', async () => {
  await remove();
  await remove();
  expect((await db.query('select * from bills')).rows).toHaveLength(0);
  expect((await db.query('select * from bill_items')).rows).toHaveLength(0);
  expect((await db.query('select * from orders')).rows).toHaveLength(1);
  expect((await db.query('select * from measurements')).rows).toHaveLength(1);
  expect((await db.query('select * from customers')).rows).toHaveLength(1);
  await expect(create()).rejects.toThrow('deleted');
  await create(crypto.randomUUID());
  expect((await db.query('select * from bills')).rows).toHaveLength(1);
});
it('denies other owners, super-admins, anonymous/direct writes and paused owners', async () => {
  await actor(B);
  await expect(edit()).rejects.toThrow('not found');
  await expect(remove()).rejects.toThrow('not found');
  await actor(ADMIN);
  await expect(edit()).rejects.toThrow('read-only');
  await expect(remove()).rejects.toThrow('read-only');
  await actor('', 'anon');
  await expect(edit()).rejects.toThrow('permission denied');
  await actor();
  await expect(db.exec('delete from bills')).rejects.toThrow('permission denied');
  await expect(db.exec('update bills set subtotal=0')).rejects.toThrow('permission denied');
  await actor(A, 'postgres');
  await db.exec('update notebook_private.control set paused=true');
  await actor();
  await expect(edit()).rejects.toThrow('paused');
  await expect(remove()).rejects.toThrow('paused');
});
