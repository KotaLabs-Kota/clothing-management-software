import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
const db = new PGlite();
const owner = '11111111-1111-4111-8111-111111111111',
  admin = '22222222-2222-4222-8222-222222222222',
  other = '33333333-3333-4333-8333-333333333333',
  unconfirmed = '44444444-4444-4444-8444-444444444444',
  photo = '55555555-5555-4555-8555-555555555555',
  order = '66666666-6666-4666-8666-666666666666',
  bill = '77777777-7777-4777-8777-777777777777';
let customer: string;
async function actor(id: string, role = 'authenticated') {
  await db.exec(
    `reset role;select set_config('request.jwt.claim.sub','${id}',false);set role ${role};`,
  );
}
async function rpc(name: string, args: unknown[] = []) {
  return (
    await db.query<Record<string, any>>(
      `select to_jsonb(public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')})) as result`,
      args,
    )
  ).rows[0].result;
}
beforeAll(async () => {
  await db.exec(
    `create schema auth;create role authenticated;create role anon;create role service_role bypassrls;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;insert into auth.users values('${owner}','owner@example.test',now()),('${admin}','approved@example.test',now()),('${other}','other@example.test',now()),('${unconfirmed}','unconfirmed@example.test',null);`,
  );
  await db.exec(
    readFileSync('supabase/migrations/20261130122255_notebook_initial_schema.sql', 'utf8'),
  );
  await db.exec(readFileSync('supabase/migrations/20261130161615_notebook_admin.sql', 'utf8'));
  await db.exec(
    readFileSync('supabase/migrations/20261130164734_notebook_pause_message.sql', 'utf8'),
  );
  await db.exec(
    readFileSync('supabase/migrations/20261130174520_notebook_order_designs.sql', 'utf8'),
  );
  await db.exec(
    `insert into notebook_private.admins(user_id) values('${admin}'),('${unconfirmed}');`,
  );
  await actor(owner);
  customer = (
    await db.query<{ id: string }>(
      `insert into customers(name,phone) values('Real owner','9876543210') returning id`,
    )
  ).rows[0].id;
  await actor('', 'service_role');
  await db.query(
    `insert into measurements(id,owner_id,customer_id,image_key,measurement_date,content_hash,upload_state) values($1,$2,$3,$4,'2026-11-28',$5,'ready')`,
    [photo, owner, customer, `${owner}/${customer}/2026-11-28/${photo}.jpg`, 'a'.repeat(64)],
  );
  await actor(owner);
  await rpc('save_notebook_order', [order, customer, photo, '2026-11-28', 'Keep loose']);
  await rpc('save_notebook_bill', [
    bill,
    customer,
    order,
    '2026-11-28',
    JSON.stringify([{ description: 'Stitching', amount: 10000 }]),
    0,
    0,
  ]);
}, 30000);
afterAll(() => db.close());
describe('server-protected administrator and pause controls', () => {
  it('requires a confirmed, explicitly provisioned UUID, not client metadata or email', async () => {
    await actor(owner);
    expect((await rpc('notebook_access')).is_admin).toBe(false);
    await db.exec(
      `select set_config('request.jwt.claims','{"user_metadata":{"is_admin":true},"email":"approved@example.test"}',false)`,
    );
    expect(await rpc('notebook_is_admin')).toBe(false);
    await actor(unconfirmed);
    expect(await rpc('notebook_is_admin')).toBe(false);
    await actor(admin);
    expect(await rpc('notebook_is_admin')).toBe(true);
  });
  it('blocks anon and owners from admin inspection, access changes and private control tables', async () => {
    await actor(owner);
    await expect(rpc('notebook_admin_records', ['customers', 0])).rejects.toThrow(/Administrator/);
    await expect(rpc('notebook_admin_pause', [true, 'Not allowed'])).rejects.toThrow(
      /Administrator/,
    );
    await expect(db.query('select * from notebook_private.admins')).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      db.query(`insert into notebook_private.admins(user_id) values('${owner}')`),
    ).rejects.toThrow(/permission denied/);
    await actor('', 'anon');
    await expect(rpc('notebook_access')).rejects.toThrow(/permission denied/);
  });
  it('keeps admin inspection read-only, paginated, allowlisted and audited', async () => {
    await actor(admin);
    const data = await rpc('notebook_admin_records', ['measurements', 0]);
    expect(data.count).toBe(1);
    expect(data.rows).toHaveLength(1);
    expect(data.rows[0]).not.toHaveProperty('image_key');
    expect(data.rows[0]).not.toHaveProperty('content_hash');
    expect((await rpc('notebook_admin_records', ['measurements', 1])).rows).toHaveLength(0);
    await expect(rpc('notebook_admin_records', ['auth.users', 0])).rejects.toThrow(/Invalid/);
    await expect(rpc('notebook_admin_records', ['customers', -1])).rejects.toThrow(/Invalid/);
    expect((await db.query('select * from customers')).rows).toHaveLength(0);
    await expect(
      db.query(`insert into customers(name,phone) values('Admin write','9988776655')`),
    ).rejects.toThrow(/read-only/);
    expect((await rpc('notebook_admin_audit', [0])).some((r: any) => r.action === 'inspect')).toBe(
      true,
    );
  });
  it('locks pause until the updated Worker has been verified out of band', async () => {
    await actor(admin);
    await expect(rpc('notebook_admin_pause', [true, 'Testing pause'])).rejects.toThrow(
      /Worker update/,
    );
    await expect(
      db.query('update notebook_private.control set media_verified=true'),
    ).rejects.toThrow(/permission denied/);
    await db.exec('reset role;update notebook_private.control set media_verified=true');
  });
  it('validates the audit reason and records pause atomically', async () => {
    await actor(admin);
    await expect(rpc('notebook_admin_pause', [true, ''])).rejects.toThrow(/reason/);
    const state = await rpc('notebook_admin_pause', [true, 'Maintenance check']);
    expect(state.paused).toBe(true);
    expect((await rpc('notebook_admin_audit', [0]))[0]).toMatchObject({
      actor: admin,
      action: 'pause',
      reason: 'Maintenance check',
    });
  });
  it('blocks paused owner reads and writes, including direct REST-equivalent queries', async () => {
    await actor(owner);
    for (const table of ['customers', 'measurements', 'orders', 'bills', 'bill_items'])
      expect((await db.query(`select * from ${table}`)).rows).toHaveLength(0);
    await expect(
      db.query(`insert into customers(name,phone) values('Blocked','9988776655')`),
    ).rejects.toThrow(/paused/);
    expect(await rpc('notebook_access')).toMatchObject({
      paused: true,
      pause_reason: 'Maintenance check',
    });
  });
  it('blocks security-definer save retries and privileged Worker mutations while paused', async () => {
    await actor(owner);
    await expect(
      rpc('save_notebook_order', [order, customer, photo, '2026-11-28', 'Keep loose']),
    ).rejects.toThrow(/paused/);
    await expect(
      rpc('save_notebook_bill', [
        bill,
        customer,
        order,
        '2026-11-28',
        JSON.stringify([{ description: 'Stitching', amount: 10000 }]),
        0,
        0,
      ]),
    ).rejects.toThrow(/paused/);
    await actor('', 'service_role');
    await expect(
      db.query(`update measurements set upload_state='ready' where id=$1`, [photo]),
    ).rejects.toThrow(/paused/);
  });
  it('denies paused owner and foreign-owner media but permits audited admin photo viewing', async () => {
    await actor(owner);
    await expect(rpc('notebook_media_access', [photo])).rejects.toThrow(/paused/);
    await expect(rpc('notebook_media_access', [null])).rejects.toThrow(/paused/);
    await actor(admin);
    expect((await rpc('notebook_media_access', [photo])).owner_id).toBe(owner);
    expect((await rpc('notebook_access')).pause_reason).toBe('Maintenance check');
    await expect(rpc('notebook_media_access', [null])).rejects.toThrow(/read-only/);
    expect((await rpc('notebook_admin_audit', [0]))[0]).toMatchObject({
      action: 'view_photo',
      target: photo,
    });
  });
  it('resumes without deleting records and keeps two-owner isolation intact', async () => {
    await actor(admin);
    expect((await rpc('notebook_admin_pause', [false, 'Maintenance complete'])).paused).toBe(false);
    await actor(owner);
    expect((await db.query('select * from customers')).rows).toHaveLength(1);
    expect((await rpc('notebook_media_access', [photo])).owner_id).toBe(owner);
    expect((await rpc('notebook_access')).pause_reason).toBeNull();
    await actor(other);
    expect(await rpc('notebook_media_access', [photo])).toBe(null);
    expect((await db.query('select * from customers')).rows).toHaveLength(0);
  });
  it('cannot bypass wrappers by calling private implementations or mutate audits', async () => {
    await actor(owner);
    await expect(
      db.query('select notebook_private.save_notebook_order(null,null,null,null,null)'),
    ).rejects.toThrow(/permission denied/);
    await actor(admin);
    await expect(db.query('delete from notebook_private.audit')).rejects.toThrow(
      /permission denied/,
    );
    await actor('', 'service_role');
    await expect(rpc('notebook_media_access', [photo])).rejects.toThrow(/permission denied/);
  });
});

const designOne = '88888888-8888-4888-8888-888888888888',
  designTwo = '99999999-9999-4999-8999-999999999999',
  designOrder = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
describe('persisted order designs', () => {
  it('keeps upload reservations private and prevents clients forging links', async () => {
    await actor('', 'service_role');
    for (const [id, type, extension] of [
      [designOne, 'image/jpeg', 'jpg'],
      [designTwo, 'image/png', 'png'],
    ])
      await db.query(
        `insert into order_designs(id,owner_id,customer_id,image_key,content_type,content_hash,upload_state) values($1,$2,$3,$4,$5,$6,'ready')`,
        [
          id,
          owner,
          customer,
          `${owner}/${customer}/designs/${id}.${extension}`,
          type,
          'b'.repeat(64),
        ],
      );
    await actor(owner);
    expect((await db.query('select * from order_designs')).rows).toHaveLength(0);
    expect(await rpc('notebook_design_access', [designOne])).toBe(null);
    await expect(db.query('update order_designs set order_id=$1', [order])).rejects.toThrow(
      /permission denied/,
    );
    await expect(db.query('delete from order_designs')).rejects.toThrow(/permission denied/);
    await actor('', 'anon');
    await expect(rpc('notebook_design_access', [designOne])).rejects.toThrow(/permission denied/);
  });
  it('atomically attaches ready designs in selection order and retries without duplicates', async () => {
    await actor(owner);
    const args = [
      designOrder,
      customer,
      photo,
      '2026-11-28',
      'Saved designs',
      [designTwo, designOne],
    ];
    const result = await rpc('save_notebook_order_designs', args);
    expect(result.design_ids).toEqual([designTwo, designOne]);
    expect((await rpc('save_notebook_order_designs', args)).id).toBe(designOrder);
    const rows = (
      await db.query<{ id: string; position: number; order_id: string }>(
        'select * from order_designs order by position',
      )
    ).rows;
    expect(rows.map((r) => r.id)).toEqual([designTwo, designOne]);
    expect(rows.every((r) => r.order_id === designOrder)).toBe(true);
    await expect(rpc('save_notebook_order_designs', [...args.slice(0, 5), []])).rejects.toThrow(
      /different designs/,
    );
    await expect(
      rpc('save_notebook_order_designs', [...args.slice(0, 4), 'changed', args[5]]),
    ).rejects.toThrow(/different details/);
  });
  it('rolls back order creation for missing, already-linked or duplicate selections', async () => {
    await actor(owner);
    const nextOrder = crypto.randomUUID();
    for (const ids of [[crypto.randomUUID()], [designOne], [designOne, designOne]])
      await expect(
        rpc('save_notebook_order_designs', [nextOrder, customer, photo, '2026-11-28', '', ids]),
      ).rejects.toThrow(/not ready|Invalid design/);
    expect((await db.query('select id from orders where id=$1', [nextOrder])).rows).toHaveLength(0);
    await actor(other);
    expect((await db.query('select * from order_designs')).rows).toHaveLength(0);
    expect(await rpc('notebook_design_access', [designOne])).toBe(null);
    await expect(
      rpc('save_notebook_order_designs', [
        nextOrder,
        customer,
        photo,
        '2026-11-28',
        '',
        [designOne],
      ]),
    ).rejects.toThrow();
  });
  it('links bills to the exact immutable order without copying images', async () => {
    await actor(owner);
    const result = await rpc('save_notebook_bill', [
      crypto.randomUUID(),
      customer,
      designOrder,
      '2026-11-28',
      JSON.stringify([{ description: 'Stitching', amount: 10000 }]),
      0,
      0,
    ]);
    expect(result.order_id).toBe(designOrder);
    expect(
      (await db.query('select * from order_designs where order_id=$1', [result.order_id])).rows,
    ).toHaveLength(2);
    expect(
      (await db.query('select * from order_designs where order_id=$1', [order])).rows,
    ).toHaveLength(0);
  });
  it('blocks designs and privileged upload writes while paused but audits read-only admin access', async () => {
    await actor(admin);
    await rpc('notebook_admin_pause', [true, 'Design security test']);
    await actor(owner);
    expect((await db.query('select * from order_designs')).rows).toHaveLength(0);
    await expect(rpc('notebook_design_access', [designOne])).rejects.toThrow(/paused/);
    await expect(rpc('notebook_design_access', [null])).rejects.toThrow(/paused/);
    await expect(
      rpc('save_notebook_order_designs', [
        designOrder,
        customer,
        photo,
        '2026-11-28',
        'Saved designs',
        [designTwo, designOne],
      ]),
    ).rejects.toThrow(/paused/);
    await actor('', 'service_role');
    await expect(
      db.query(`update order_designs set upload_state='ready' where id=$1`, [designOne]),
    ).rejects.toThrow(/paused/);
    await actor(admin);
    expect((await rpc('notebook_design_access', [designTwo])).content_type).toBe('image/png');
    expect((await rpc('notebook_admin_audit', [0]))[0]).toMatchObject({
      action: 'view_design',
      target: designTwo,
    });
    const inspected = await rpc('notebook_admin_records', ['order_designs', 0]);
    expect(inspected.count).toBe(2);
    expect(inspected.rows[0]).not.toHaveProperty('image_key');
    expect(inspected.rows[0]).not.toHaveProperty('content_hash');
    await expect(rpc('notebook_design_access', [null])).rejects.toThrow(/read-only/);
    await rpc('notebook_admin_pause', [false, 'Design security complete']);
    await actor(owner);
    expect((await rpc('notebook_design_access', [designOne])).owner_id).toBe(owner);
    await actor('', 'service_role');
    await expect(
      db.query('update order_designs set order_id=null where id=$1', [designOne]),
    ).rejects.toThrow(/permission denied/);
  });
});
