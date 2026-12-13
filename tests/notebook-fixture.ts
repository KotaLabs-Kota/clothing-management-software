import type { Page } from '@playwright/test';
export const owner = '11111111-1111-4111-8111-111111111111',
  customerId = '22222222-2222-4222-8222-222222222222',
  photoId = '33333333-3333-4333-8333-333333333333';
export async function setup(
  page: Page,
  { signedIn = true, share = true, admin = false, paused = false, mediaVerified = true } = {},
) {
  const date = new Date().toLocaleDateString('en-CA'),
    stamp = new Date().toISOString();
  const customer = {
    id: customerId,
    owner_id: owner,
    name: 'Priya Sharma',
    phone: '9876543210',
    address: 'Kota',
    customer_code: 'KL-00000001',
    created_at: stamp,
    updated_at: stamp,
    deleted_at: null,
  };
  const photo = {
    id: photoId,
    owner_id: owner,
    customer_id: customerId,
    measurement_date: date,
    notes: 'Original notebook page',
    created_at: stamp,
    image_key: `${owner}/${customerId}/${date}/${photoId}.jpg`,
    upload_state: 'ready',
  };
  const store: Record<string, any[]> = {
    customers: [customer],
    measurements: [photo],
    orders: [],
    order_designs: [],
    bills: [],
    expenses: [],
    bill_items: [],
    uploads: [],
    access: [
      {
        is_admin: admin,
        paused,
        media_verified: mediaVerified,
        changed_at: stamp,
        pause_reason: paused ? 'Maintenance in progress' : null,
      },
    ],
    audit: [],
  };
  await page.addInitScript(
    ({ signedIn, share, owner }) => {
      const payload = {
        sub: owner,
        exp: Math.floor(Date.now() / 1000) + 3600,
        iat: Math.floor(Date.now() / 1000),
        aud: 'authenticated',
        role: 'authenticated',
      };
      const token =
        btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) +
        '.' +
        btoa(JSON.stringify(payload)) +
        '.test';
      if (signedIn)
        localStorage.setItem(
          'sb-notebook-test-auth-token',
          JSON.stringify({
            access_token: token,
            refresh_token: 'test',
            expires_at: payload.exp,
            token_type: 'bearer',
            user: {
              id: owner,
              email: 'owner@example.test',
              aud: 'authenticated',
              role: 'authenticated',
            },
          }),
        );
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => share });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data: any) => {
          (window as any).shared = {
            text: data.text,
            files: (data.files || []).map((f: File) => ({
              name: f.name,
              type: f.type,
              size: f.size,
            })),
          };
        },
      });
    },
    { signedIn, share, owner },
  );
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,PUT,HEAD,OPTIONS',
    'access-control-expose-headers': 'Content-Range',
  };
  await page.route('https://notebook-test.supabase.co/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname.split('/').at(-1)!;
    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const send = (data: unknown, status = 200, total?: number) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: {
          ...cors,
          ...(total !== undefined
            ? { 'content-range': `0-${Math.max(0, total - 1)}/${total}` }
            : {}),
        },
        body: req.method() === 'HEAD' ? '' : JSON.stringify(data),
      });
    if (url.pathname.includes('/auth/')) {
      await send(
        path === 'token' ? { error: 'Invalid login credentials' } : { id: owner },
        path === 'token' ? 400 : 200,
      );
      return;
    }
    const body = req.postDataJSON() as any;
    if (path === 'notebook_access') {
      await send(store.access[0]);
      return;
    }
    if (path === 'notebook_finance') {
      const month = body.p_month.slice(0, 7);
      const income = store.bills
        .filter((b) => b.bill_date.startsWith(month))
        .reduce((s, b) => s + b.total_amount, 0);
      const expenses = store.expenses
        .filter((e) => e.expense_date.startsWith(month))
        .reduce((s, e) => s + e.amount, 0);
      const months: Record<string, number> = {};
      for (const e of store.expenses) {
        const m = e.expense_date.slice(0, 7);
        months[m] = (months[m] || 0) + e.amount;
      }
      await send({
        income,
        expenses,
        profit: income - expenses,
        months: Object.keys(months)
          .sort()
          .reverse()
          .map((month) => ({ month, amount: months[month] })),
      });
      return;
    }
    if (path === 'delete_notebook_expense') {
      const row = store.expenses.find((e) => e.id === body.p_id);
      if (row && row.amount !== body.p_expected_amount) {
        await send(
          {
            message: 'This expense changed on another device. Reopen it before deleting.',
            code: '40001',
          },
          409,
        );
        return;
      }
      store.expenses = store.expenses.filter((e) => e.id !== body.p_id);
      await send(null);
      return;
    }
    if (path === 'update_notebook_expense_amount') {
      const row = store.expenses.find((e) => e.id === body.p_id);
      if (!row) {
        await send({ message: 'Expense not found. Reopen the expense list.' }, 400);
        return;
      }
      if (row.amount !== body.p_amount && row.amount !== body.p_expected_amount) {
        await send(
          {
            message: 'This expense changed on another device. Reopen it before editing.',
            code: '40001',
          },
          409,
        );
        return;
      }
      row.amount = body.p_amount;
      await send(row);
      return;
    }
    if (path === 'save_notebook_expense') {
      let row = store.expenses.find((e) => e.id === body.p_id);
      if (!row) {
        row = {
          id: body.p_id,
          expense_date: body.p_date,
          amount: body.p_amount,
          note: body.p_note,
          created_at: stamp,
        };
        store.expenses.push(row);
      }
      await send(row);
      return;
    }
    if (path.startsWith('notebook_admin_')) {
      if (!store.access[0].is_admin) {
        await send({ message: 'Administrator access required' }, 403);
        return;
      }
      if (path === 'notebook_admin_pause') {
        store.access[0].paused = body.p_paused;
        store.access[0].pause_reason = body.p_paused ? body.p_reason : null;
        store.audit.unshift({
          id: store.audit.length + 1,
          action: body.p_paused ? 'pause' : 'resume',
          reason: body.p_reason,
        });
        await send(store.access[0]);
        return;
      }
      if (path === 'notebook_admin_audit') {
        await send(store.audit.slice(body.p_page * 25, body.p_page * 25 + 25));
        return;
      }
      if (path === 'notebook_admin_records') {
        const rows = store[body.p_table] || [];
        await send({
          rows: rows.slice(body.p_page * 25, body.p_page * 25 + 25),
          count: rows.length,
        });
        return;
      }
    }
    if (path === 'save_notebook_order' || path === 'save_notebook_order_designs') {
      let row = store.orders.find((o) => o.id === body.p_id);
      if (!row) {
        row = {
          id: body.p_id,
          owner_id: owner,
          customer_id: body.p_customer,
          measurement_id: body.p_measurement,
          order_number: `ORD-${store.orders.length + 1}`,
          order_date: body.p_date,
          instructions: body.p_instructions,
          design_ids: body.p_designs || [],
          status: 'Recorded',
          created_at: stamp,
        };
        store.orders.push(row);
      }
      for (const [position, id] of (body.p_designs || []).entries()) {
        const design = store.order_designs.find((d) => d.id === id);
        if (design) Object.assign(design, { order_id: row.id, position });
      }
      await send(row);
      return;
    }
    if (path === 'update_notebook_bill' || path === 'delete_notebook_bill') {
      const row = store.bills.find((b) => b.id === body.p_id);
      if (!row) {
        await send({ message: 'Bill not found. Close and reopen the bill list.' }, 400);
        return;
      }
      if (path === 'update_notebook_bill' && row.last_change_id === body.p_change) {
        await send(row);
        return;
      }
      if ((row.revision || 1) !== body.p_expected_revision) {
        await send(
          { message: 'This bill changed on another device. Close and reopen it.', code: '40001' },
          409,
        );
        return;
      }
      if (path === 'delete_notebook_bill') {
        store.bills.splice(store.bills.indexOf(row), 1);
        store.bill_items.splice(
          0,
          store.bill_items.length,
          ...store.bills.flatMap((b) => b.bill_items),
        );
        await send(null);
        return;
      }
      const subtotal = body.p_items.reduce((sum: number, i: any) => sum + i.amount, 0);
      Object.assign(row, {
        bill_date: body.p_date,
        bill_items: body.p_items,
        subtotal,
        discount: body.p_discount,
        advance_amount: body.p_advance,
        total_amount: subtotal - body.p_discount,
        balance_amount: subtotal - body.p_discount - body.p_advance,
        revision: (row.revision || 1) + 1,
        last_change_id: body.p_change,
      });
      store.bill_items.splice(
        0,
        store.bill_items.length,
        ...store.bills.flatMap((b) => b.bill_items),
      );
      await send(row);
      return;
    }
    if (path === 'save_notebook_bill') {
      let row = store.bills.find((b) => b.id === body.p_id);
      if (!row && body.p_order && store.bills.some((b) => b.order_id === body.p_order)) {
        await send({ code: '23505', message: 'This order already has a bill.' }, 409);
        return;
      }
      if (!row) {
        const subtotal = body.p_items.reduce((s: number, i: any) => s + i.amount, 0);
        row = {
          id: body.p_id,
          customer_id: body.p_customer,
          order_id: body.p_order,
          bill_number: `BILL-${store.bills.length + 1}`,
          bill_date: body.p_date,
          subtotal,
          discount: body.p_discount,
          total_amount: subtotal - body.p_discount,
          advance_amount: body.p_advance,
          balance_amount: subtotal - body.p_discount - body.p_advance,
          created_at: stamp,
          bill_items: body.p_items,
        };
        store.bills.push(row);
        store.bill_items.push(...row.bill_items);
      }
      await send(row);
      return;
    }
    let data = store[path];
    if (!data) {
      await send({ message: 'Unknown table' }, 404);
      return;
    }
    let filtered = data.filter((r) => {
      for (const [key, v] of url.searchParams) {
        if (v.startsWith('eq.') && String(r[key]) !== v.slice(3)) return false;
        if (v === 'is.null' && r[key] != null) return false;
        if (v.startsWith('gte.') && String(r[key]) < v.slice(4)) return false;
        if (v.startsWith('lte.') && String(r[key]) > v.slice(4)) return false;
      }
      const or = url.searchParams.get('or');
      if (or) {
        const clauses = or.replace(/^\(|\)$/g, '').split(',');
        if (
          !clauses.some((clause) => {
            const match = clause.match(/^(\w+)\.ilike\.%([^%]*)%$/);
            return (
              match &&
              String(r[match[1]] || '')
                .toLowerCase()
                .includes(match[2].toLowerCase())
            );
          })
        )
          return false;
      }
      return true;
    });
    if (req.method() === 'POST') {
      const row = {
        ...body,
        id: crypto.randomUUID(),
        owner_id: owner,
        customer_code: `KL-${data.length + 1}`,
        created_at: stamp,
        updated_at: stamp,
        deleted_at: null,
      };
      data.push(row);
      await send(row, 201);
      return;
    }
    if (req.method() === 'PATCH') {
      filtered.forEach((r) => Object.assign(r, body));
      await send(filtered[0]);
      return;
    }
    const select = url.searchParams.get('select') || '';
    if (select.includes('customers('))
      filtered = filtered.map((r) => ({
        ...r,
        customers: store.customers.find((c) => c.id === r.customer_id),
      }));
    if (select.includes('orders('))
      filtered = filtered.map((r) => ({
        ...r,
        orders: store.orders.find((o) => o.id === r.order_id) || null,
      }));
    if (path === 'orders' && select.includes('bills('))
      filtered = filtered.map((r) => ({
        ...r,
        bills: store.bills.filter((b) => b.order_id === r.id),
      }));
    const total = filtered.length;
    filtered = filtered.slice(
      Number(url.searchParams.get('offset') || 0),
      Number(url.searchParams.get('offset') || 0) + Number(url.searchParams.get('limit') || 500),
    );
    await send(
      req.headers()['accept']?.includes('vnd.pgrst.object') ? filtered[0] || null : filtered,
      200,
      total,
    );
  });
  const jpg = Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCfAAf/2Q==',
    'base64',
  );
  await page.route('https://photos.test/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (new URL(req.url()).pathname === '/control-version') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: cors,
        body: JSON.stringify({ protocol: 'notebook-control-v1', features: ['order-designs-v1'] }),
      });
      return;
    }
    if (req.method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'image/jpeg', headers: cors, body: jpg });
      return;
    }
    store.uploads.push(req.url());
    const metadata = JSON.parse(decodeURIComponent(req.headers()['x-photo-metadata'])),
      id = new URL(req.url()).pathname.split('/').at(-1)!;
    const design = new URL(req.url()).pathname.startsWith('/designs/');
    const result = design
      ? {
          id,
          owner_id: owner,
          customer_id: metadata.customer_id,
          order_id: null,
          position: 0,
          content_type: req.headers()['content-type'],
          upload_state: 'ready',
          created_at: stamp,
        }
      : { ...photo, ...metadata, id };
    const target = design ? store.order_designs : store.measurements;
    if (!target.some((m) => m.id === id)) target.push(result);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: cors,
      body: JSON.stringify(result),
    });
  });
  return store;
}
export async function notebookPhoto(page: Page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 1600;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1200, 1600);
    ctx.fillStyle = '#111';
    ctx.font = '40px sans-serif';
    ctx.fillText('Notebook measurement page', 80, 120);
    ctx.fillText('Customer: Priya', 80, 220);
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  return { name: 'notebook.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') };
}
