import { PGlite } from '@electric-sql/pglite';
import { expenseValue } from './model';
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, afterAll, describe, it, expect } from 'vitest';
const db = new PGlite();
const A = '11111111-1111-4111-8111-111111111111',
  B = '22222222-2222-4222-8222-222222222222',
  ADMIN = '33333333-3333-4333-8333-333333333333';
const E = '44444444-4444-4444-8444-444444444444',
  F = '55555555-5555-4555-8555-555555555555',
  G = '66666666-6666-4666-8666-666666666666';
async function actor(uid: string, role = 'authenticated') {
  await db.exec(
    `reset role;select set_config('request.jwt.claim.sub','${uid}',false);set role ${role};`,
  );
}
async function save(id = E, date = '2026-11-28', amount = 10000, note = '') {
  return db.query('select save_notebook_expense($1,$2,$3,$4)', [id, date, amount, note]);
}
async function finance() {
  return (await db.query<{ result: any }>(`select notebook_finance('2026-11-01') as result`))
    .rows[0].result;
}
beforeAll(async () => {
  await db.exec(
    `create schema auth;create role authenticated;create role anon;create role service_role bypassrls;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;insert into auth.users values('${A}','a@test.example',now()),('${B}','b@test.example',now()),('${ADMIN}','admin@test.example',now());`,
  );
  for (const file of [
    '20261130122255_notebook_initial_schema.sql',
    '20261130161615_notebook_admin.sql',
    '20261205133030_notebook_expenses.sql',
    '20261205134758_notebook_edit_expense_amount.sql',
    '20261213150000_notebook_delete_expense.sql',
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'));
  await db.exec(`insert into notebook_private.admins(user_id) values('${ADMIN}')`);
  await actor(A);
  const c = (
    await db.query<{ id: string }>(
      `insert into customers(name,phone) values('Owner','9876543210') returning id`,
    )
  ).rows[0].id;
  await db.query(`select save_notebook_bill($1,$2,null,'2026-11-01',$3,10000,10000)`, [
    G,
    c,
    JSON.stringify([{ description: 'Stitching', amount: 100000 }]),
  ]);
}, 30000);
beforeEach(async () => {
  await actor('', 'postgres');
  await db.exec(
    'update notebook_private.control set paused=false; truncate expenses, notebook_private.deleted_expenses;',
  );
  await actor(A);
});
afterAll(() => db.close());
describe('expense migration and monthly finance', () => {
  it('deletes only the selected expense, refreshes finance, retries safely and blocks resurrection', async () => {
    await save(E, '2026-11-28', 10000, 'Thread');
    await save(F, '2026-11-28', 20000, 'Rent');
    const remove = () => db.query('select delete_notebook_expense($1,10000)', [E]);
    await actor(B);
    await expect(remove()).rejects.toThrow(/not found/);
    await actor(ADMIN);
    await expect(remove()).rejects.toThrow(/read-only/);
    await actor('', 'anon');
    await expect(remove()).rejects.toThrow(/permission denied/);
    await actor('', 'postgres');
    await db.exec('update notebook_private.control set paused=true');
    await actor(A);
    await expect(remove()).rejects.toThrow(/paused/);
    await actor('', 'postgres');
    await db.exec('update notebook_private.control set paused=false');
    await actor(A);
    await expect(db.query('select delete_notebook_expense($1,9000)', [E])).rejects.toThrow(
      /another device/,
    );
    await remove();
    await remove();
    expect((await db.query<{ id: string }>('select id from expenses')).rows).toEqual([{ id: F }]);
    expect((await finance()).expenses).toBe(20000);
    expect((await finance()).profit).toBe(70000);
    await expect(save(E)).rejects.toThrow(/deleted/);
    await actor(B);
    await expect(remove()).rejects.toThrow(/not found/);
  });

  it('edits only the amount, retries safely and rejects stale or cross-owner edits', async () => {
    await save(E, '2026-11-28', 10000, 'Thread');
    const edit = (amount: number, expected = 10000) =>
      db.query<{ result: any }>(
        'select to_jsonb(update_notebook_expense_amount($1,$2,$3)) as result',
        [E, amount, expected],
      );
    const before = (await db.query<{ result: any }>('select to_jsonb(e) as result from expenses e'))
      .rows[0].result;
    const after = (await edit(15000)).rows[0].result;
    expect(after).toEqual({ ...before, amount: 15000 });
    await edit(15000); // Lost response retry must not apply another change.
    expect((await finance()).expenses).toBe(15000);
    expect((await finance()).profit).toBe(75000);
    await expect(edit(17000)).rejects.toThrow(/another device/);
    await actor(B);
    await expect(edit(20000, 15000)).rejects.toThrow(/not found/);
    await actor(A);
    for (const amount of [0, -1, 1000000000])
      await expect(edit(amount, 15000)).rejects.toThrow(/greater than zero/);
    await expect(
      db.query('select update_notebook_expense_amount($1,null,15000)', [E]),
    ).rejects.toThrow(/greater than zero/);
    await actor(ADMIN);
    await expect(edit(20000, 15000)).rejects.toThrow(/read-only/);
    await actor('', 'anon');
    await expect(edit(20000, 15000)).rejects.toThrow(/permission denied/);
    await actor('', 'postgres');
    await db.exec('update notebook_private.control set paused=true');
    await actor(A);
    await expect(edit(20000, 15000)).rejects.toThrow(/paused/);
  });

  it('saves once on retry, trims notes, rejects changed retries and cross-owner collisions', async () => {
    await save(E, '2026-11-28', 10000, ' Thread ');
    await save(E, '2026-11-28', 10000, 'Thread');
    expect((await db.query('select * from expenses')).rows).toHaveLength(1);
    await expect(save(E, '2026-11-28', 12000, 'Thread')).rejects.toThrow(/different details/);
    await actor(B);
    await expect(save(E, '2026-11-28', 10000, 'Thread')).rejects.toThrow(/different details/);
    expect((await db.query('select * from expenses')).rows).toHaveLength(0);
  });
  it('calculates complete monthly totals after discount by bill date, with owner isolation and negative profit', async () => {
    await save(E, '2026-11-01', 100000);
    await save(F, '2026-11-30', 20000);
    await save(G, '2026-12-01', 5000);
    await actor(B);
    await save('77777777-7777-4777-8777-777777777777', '2026-11-01', 99999);
    expect((await finance()).income).toBe(0);
    await actor(A);
    expect(await finance()).toEqual({
      income: 90000,
      expenses: 120000,
      profit: -30000,
      months: [
        { month: '2026-12', amount: 5000 },
        { month: '2026-11', amount: 120000 },
      ],
    });
  });
  it('rejects zero, negative, null and excessive amounts, invalid dates and long notes', async () => {
    for (const value of [0, -1, 1000000000])
      await expect(save(E, '2026-11-28', value)).rejects.toThrow(/valid date/);
    await expect(db.query(`select save_notebook_expense($1,null,100,'')`, [E])).rejects.toThrow(
      /valid date/,
    );
    await expect(save(E, '1800-01-01')).rejects.toThrow(/valid date/);
    await expect(save(E, '2026-11-28', 100, 'x'.repeat(1001))).rejects.toThrow(/valid date/);
    await expect(db.query(`select notebook_finance(null)`)).rejects.toThrow(/valid month/);
  });
  it('denies direct writes, anonymous access, and administrator writes/finance reads', async () => {
    await expect(
      db.query(
        `insert into expenses(id,owner_id,expense_date,amount) values($1,$2,'2026-11-01',100)`,
        [E, B],
      ),
    ).rejects.toThrow(/permission denied/);
    await save();
    await expect(db.query('delete from expenses')).rejects.toThrow(/permission denied/);
    await expect(db.query('update expenses set amount=1')).rejects.toThrow(/permission denied/);
    await actor('', 'anon');
    await expect(save()).rejects.toThrow(/permission denied/);
    await expect(db.query('select * from expenses')).rejects.toThrow(/permission denied/);
    await actor(ADMIN);
    await expect(save()).rejects.toThrow(/read-only/);
    await expect(finance()).rejects.toThrow(/read-only/);
    expect((await db.query('select * from expenses')).rows).toHaveLength(0);
  });
  it('blocks paused shops at both read and write boundaries, including retry', async () => {
    await save();
    await actor('', 'postgres');
    await db.exec('update notebook_private.control set paused=true');
    await actor(A);
    await expect(save()).rejects.toThrow(/paused/);
    await expect(finance()).rejects.toThrow(/paused/);
    expect((await db.query('select * from expenses')).rows).toHaveLength(0);
  });
});

it('validates expense fields in integer paise before sending, with an optional trimmed note', () => {
  expect(expenseValue('2026-11-28', '10.25', ' Thread ')).toEqual({
    date: '2026-11-28',
    amount: 1025,
    note: 'Thread',
  });
  expect(expenseValue('2026-11-28', '1', '').note).toBe('');
  for (const date of ['', '2026-99-99', '2026-02-30', '1800-01-01'])
    expect(() => expenseValue(date, '1', '')).toThrow('valid expense date');
  for (const amount of ['0', '-1', '1.001', 'NaN', '10000000'])
    expect(() => expenseValue('2026-11-28', amount, '')).toThrow();
});
