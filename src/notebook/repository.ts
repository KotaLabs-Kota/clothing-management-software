import {
  rejectCachedAccess,
  cacheIsFresh,
  cachedRead,
  readOptions,
  seed,
  seedPhoto,
  invalidateAfterWrite,
  cacheOwner,
  checkAccess,
  requireShopAccess,
  PHOTO_TTL,
  setAccessVerifier,
  queryClient,
  cacheKey,
  type Access,
} from './cache';
import { createClient } from '@supabase/supabase-js';
import type { Customer, Measurement, Order, Bill, BillItem, ReportRow, Person } from './model';
import type { Expense, Finance } from './model';
import { expenseValue, paise, validateCustomer, dateToday } from './model';
const env = import.meta.env;
export const configured = Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY);
export const supabase = configured
  ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
  : null;
setAccessVerifier(async () => checked(await client().rpc('notebook_access')) as Access);
export function client() {
  if (!supabase)
    throw new Error(
      'Online storage is not connected yet. Ask the shop administrator to finish setup. Nothing has been saved.',
    );
  return supabase;
}
export function checked<T>(result: {
  data: T;
  error: { message: string; code?: string } | null;
}): T {
  if (result.error) {
    if (['PGRST301', 'PGRST302', '42501'].includes(result.error.code || '')) rejectCachedAccess();
    throw new Error(result.error.message);
  }
  return result.data;
}
async function loadCustomers(search = '', page = 0, includeArchived = false) {
  let q = client()
    .from('customers')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false });
  if (!includeArchived) q = q.is('deleted_at', null);
  const term = search
    .replace(/[^\p{L}\p{N}\s+-]/gu, '')
    .trim()
    .slice(0, 120);
  if (term) q = q.or(`name.ilike.%${term}%,phone.ilike.%${term}%,customer_code.ilike.%${term}%`);
  const r = await q.range(page * 25, page * 25 + 24);
  checked(r);
  return { rows: r.data as Customer[], count: r.count || 0 };
}
async function loadGetCustomer(id: string) {
  for (const query of queryClient.getQueryCache().findAll({ queryKey: cacheKey('customers') })) {
    if (!query.state.isInvalidated && cacheIsFresh(query.queryKey, query.state.dataUpdatedAt)) {
      const found = (query.state.data as { rows: Customer[] } | undefined)?.rows.find(
        (c) => c.id === id,
      );
      if (found) return found;
    }
  }
  return checked(await client().from('customers').select('*').eq('id', id).single()) as Customer;
}
export async function saveCustomer(
  input: { name: string; phone: string; address: string },
  id?: string,
) {
  await requireShopAccess();
  const identity = cacheOwner();
  const done = (customer: Customer, duplicate: boolean) => {
    if (identity === cacheOwner()) {
      if (!duplicate) {
        queryClient.setQueriesData<{ rows: Customer[]; count: number }>(
          { queryKey: cacheKey('customers') },
          (old) =>
            old && {
              ...old,
              rows: old.rows.map((row) => (row.id === customer.id ? customer : row)),
            },
        );
        invalidateAfterWrite([['customers'], ['dashboard'], ['report']]);
      }
      seed(['customer', customer.id], customer);
    }
    return { customer, duplicate };
  };
  const value = {
    ...input,
    ...validateCustomer(input.name, input.phone),
    address: input.address.trim(),
  };
  if (value.address.length > 500) throw new Error('Address is too long.');
  const duplicate = checked(
    await client().from('customers').select('*').eq('phone', value.phone).maybeSingle(),
  ) as Customer | null;
  if (duplicate && duplicate.id !== id) {
    if (duplicate.deleted_at)
      throw new Error(
        'This number belongs to an archived customer. Ask the owner to restore that customer before reusing the number.',
      );
    return done(duplicate, true);
  }
  const r = id
    ? await client().from('customers').update(value).eq('id', id).select().single()
    : await client().from('customers').insert(value).select().single();
  if (r.error?.code === '23505') {
    const found = checked(
      await client().from('customers').select('*').eq('phone', value.phone).single(),
    ) as Customer;
    if (found.deleted_at) throw new Error('This mobile number belongs to an archived customer.');
    return done(found, true);
  }
  return done(checked(r) as Customer, false);
}
async function loadHistory<T>(
  table: 'measurements' | 'orders' | 'bills',
  customerId: string,
  page = 0,
) {
  let q = client()
    .from(table)
    .select(
      table === 'bills' ? '*,bill_items(*)' : table === 'orders' ? '*,bills(*,bill_items(*))' : '*',
    )
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });
  if (table === 'measurements') q = q.eq('upload_state', 'ready');
  const rows = checked(await q.range(page * 20, page * 20 + 19)) as unknown as (T & {
    bill_items?: BillItem[];
    bills?: Bill[];
  })[];
  if (table === 'bills')
    for (const bill of rows || [])
      bill.bill_items?.sort((a: BillItem, b: BillItem) => (a.position || 0) - (b.position || 0));
  if (table === 'orders')
    for (const order of rows || [])
      for (const bill of order.bills || [])
        bill.bill_items?.sort((a: BillItem, b: BillItem) => (a.position || 0) - (b.position || 0));
  return rows as T[];
}
function updateHistory<T extends { id: string; created_at: string }>(
  table: string,
  customerId: string,
  row: T,
) {
  // Publish the committed server record immediately; one active refetch reconciles paging/joins.
  queryClient.setQueriesData<T[]>({ queryKey: cacheKey('history', table, customerId) }, (old) =>
    old?.map((item) => (item.id === row.id ? row : item)),
  );
  const first = cacheKey('history', table, customerId, 0);
  if (queryClient.getQueryData(first))
    queryClient.setQueryData<T[]>(first, (old) =>
      [row, ...(old || []).filter((item) => item.id !== row.id)]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 20),
    );
}
export async function createOrder(
  id: string,
  customerId: string,
  measurementId: string,
  date: string,
  instructions: string,
) {
  await requireShopAccess();
  const identity = cacheOwner();
  const result = checked(
    await client().rpc('save_notebook_order', {
      p_id: id,
      p_customer: customerId,
      p_measurement: measurementId,
      p_date: date,
      p_instructions: instructions.trim(),
    }),
  ) as Order;
  if (identity === cacheOwner()) {
    updateHistory('orders', customerId, result);
    invalidateAfterWrite([['history', 'orders', customerId], ['dashboard'], ['report']]);
  }
  return result;
}
export async function createBill(
  id: string,
  customerId: string,
  orderId: string | null,
  date: string,
  items: BillItem[],
  discount: number,
  advance: number,
) {
  await requireShopAccess();
  const identity = cacheOwner();
  const response = await client().rpc('save_notebook_bill', {
    p_id: id,
    p_customer: customerId,
    p_order: orderId,
    p_date: date,
    p_items: items.map((i) => ({ description: i.description.trim(), amount: i.amount })),
    p_discount: discount,
    p_advance: advance,
  });
  let result: Bill;
  if (response.error?.code === '23505' && orderId) {
    const rows = checked(
      await client()
        .from('bills')
        .select('*,bill_items(*)')
        .eq('customer_id', customerId)
        .eq('order_id', orderId)
        .order('created_at')
        .order('id')
        .limit(1),
    ) as Bill[];
    if (!rows.length)
      throw new Error('This order may already have a bill. Reopen the order list to check.');
    result = rows[0];
  } else result = checked(response) as Bill;
  if (identity === cacheOwner()) {
    updateHistory('bills', customerId, { ...result, bill_items: result.bill_items || items });
    invalidateAfterWrite([
      ['history', 'bills', customerId],
      ['history', 'orders', customerId],
      ['report'],
      ['finance'],
    ]);
  }
  return result;
}
async function loadDashboard() {
  const [o, recent] = await Promise.all([
    client()
      .from('orders')
      .select('*,customers(name,phone,customer_code)', { count: 'exact' })
      .eq('order_date', dateToday())
      .order('created_at', { ascending: false })
      .limit(5),
    customers('', 0),
  ]);
  checked(o);
  return {
    count: recent.count,
    today: o.count || 0,
    orders: o.data as (Order & { customers: Person })[],
    recent: recent.rows.slice(0, 5),
  };
}
async function all(table: string, select = '*', configure?: (q: any) => any) {
  let rows: any[] = [];
  for (let page = 0; ; page++) {
    let q = client().from(table).select(select).order('id');
    if (configure) q = configure(q);
    const result = checked(await q.range(page * 500, page * 500 + 499)) as any[];
    rows.push(...result);
    if (rows.length > 10000)
      throw new Error(
        'Too many records in one export. Choose a shorter date range or ask for a full administrator backup.',
      );
    if (result.length < 500) return rows;
  }
}
async function loadReport(start: string, end: string): Promise<ReportRow[]> {
  if (!start || !end || start > end) throw new Error('Choose a valid start and end date.');
  const [bills, orders, newCustomers] = await Promise.all([
    all(
      'bills',
      '*,customers(name,phone,customer_code),orders(order_date,order_number),bill_items(description)',
      (q) => q.gte('bill_date', start).lte('bill_date', end),
    ),
    all('orders', '*,customers(name,phone,customer_code)', (q) =>
      q.gte('order_date', start).lte('order_date', end),
    ),
    all('customers', '*', (q) =>
      q
        .gte('created_at', new Date(start + 'T00:00:00').toISOString())
        .lte('created_at', new Date(end + 'T23:59:59.999').toISOString()),
    ),
  ]);
  const base = (c: Person) => ({
    customer: c.name,
    mobile: c.phone,
    customer_code: c.customer_code,
  });
  const billed = new Set(bills.map((b) => b.order_id)),
    active = new Set([...bills, ...orders].map((r) => r.customer_id));
  return [
    ...bills.map((b) => ({
      ...base(b.customers),
      order_number: b.orders?.order_number || '',
      activity_date: b.bill_date,
      order_date: b.orders?.order_date || '',
      bill_number: b.bill_number,
      description: b.bill_items.map((i: { description: string }) => i.description).join('; '),
      total: b.total_amount,
      advance: b.advance_amount,
      balance: b.balance_amount,
      kind: 'Bill' as const,
    })),
    ...orders
      .filter((o) => !billed.has(o.id))
      .map((o) => ({
        ...base(o.customers),
        order_number: o.order_number,
        activity_date: o.order_date,
        order_date: o.order_date,
        bill_number: '',
        description: o.instructions,
        total: 0,
        advance: 0,
        balance: 0,
        kind: 'Order' as const,
      })),
    ...newCustomers
      .filter((c) => !active.has(c.id))
      .map((c) => ({
        ...base(c),
        order_number: '',
        activity_date: c.created_at.slice(0, 10),
        order_date: '',
        bill_number: '',
        description: 'Customer added',
        total: 0,
        advance: 0,
        balance: 0,
        kind: 'Customer' as const,
      })),
  ].sort((a, b) => a.activity_date.localeCompare(b.activity_date));
}
export async function backupRecords() {
  await checkAccess(true);
  await requireShopAccess();
  const tables = ['customers', 'measurements', 'orders', 'bills', 'bill_items', 'order_designs'];
  const values = await Promise.all(tables.map((t) => all(t)));
  return {
    app: 'kotalabs-notebook',
    version: 1,
    exported_at: new Date().toISOString(),
    data: Object.fromEntries(tables.map((t, i) => [t, values[i]])),
  };
}
export async function photoBatch(page: number) {
  await checkAccess(true);
  await requireShopAccess();
  return checked(
    await client()
      .from('measurements')
      .select('*')
      .eq('upload_state', 'ready')
      .order('created_at')
      .range(page * 25, page * 25 + 24),
  ) as Measurement[];
}
export async function authToken() {
  const { data, error } = await client().auth.getSession();
  if (error || !data.session) throw new Error('Please sign in again.');
  return data.session.access_token;
}
export const photoServiceReady = Boolean(env.VITE_MEASUREMENTS_API_URL);
async function loadPhotoBlob(id: string, kind: 'measurements' | 'designs' = 'measurements') {
  if (!photoServiceReady) throw new Error('Private photo storage is not connected yet.');
  const r = await fetch(`${env.VITE_MEASUREMENTS_API_URL}/${kind}/${id}`, {
    headers: { Authorization: `Bearer ${await authToken()}` },
    cache: 'no-store',
  });
  if (r.status === 401 || r.status === 403) rejectCachedAccess();
  if (!r.ok)
    throw new Error(
      r.status === 401
        ? 'Please sign in again.'
        : 'Could not open the private photograph. Please retry.',
    );
  return r.blob();
}
export async function uploadPhoto(
  id: string,
  blob: Blob,
  metadata: { customer_id: string; measurement_date: string; notes: string },
  onProgress: (p: number) => void,
): Promise<Measurement> {
  await requireShopAccess();
  const identity = cacheOwner();
  const result = await uploadImage<Measurement>(id, blob, metadata, onProgress, 'measurements');
  if (identity === cacheOwner()) {
    updateHistory('measurements', metadata.customer_id, result);
    invalidateAfterWrite([['history', 'measurements', metadata.customer_id]]);
    seedPhoto(result.id, 'measurements', blob);
  }
  return result;
}
async function uploadImage<T>(
  id: string,
  blob: Blob,
  metadata: unknown,
  onProgress: (p: number) => void,
  kind: 'measurements' | 'designs',
): Promise<T> {
  if (!photoServiceReady)
    throw new Error('Private photo storage is not connected yet. Nothing has been uploaded.');
  const token = await authToken();
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', `${env.VITE_MEASUREMENTS_API_URL}/${kind}/${id}`);
    xhr.timeout = 120000;
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', blob.type);
    xhr.setRequestHeader('X-Photo-Metadata', encodeURIComponent(JSON.stringify(metadata)));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.min(95, Math.round((e.loaded / e.total) * 95)));
    };
    xhr.onerror = () =>
      reject(
        new Error(
          'Connection lost. Keep this screen open and retry; the same photograph will not be saved twice.',
        ),
      );
    xhr.ontimeout = () => reject(new Error('Upload timed out. Please retry.'));
    xhr.onload = () => {
      try {
        const value = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve(value);
        } else reject(new Error(value.error || 'Upload failed. Please retry.'));
      } catch {
        reject(new Error('The photo service returned an unexpected response. Please retry.'));
      }
    };
    xhr.send(blob);
  });
}

async function loadOrderDesigns(orderId: string, page = 0) {
  return checked(
    await client()
      .from('order_designs')
      .select('*')
      .eq('order_id', orderId)
      .eq('upload_state', 'ready')
      .order('position')
      .range(page * 20, page * 20 + 19),
  ) as import('./model').DesignPhoto[];
}
export async function saveOrderDesigns(
  id: string,
  customerId: string,
  measurementId: string,
  date: string,
  instructions: string,
  designs: { id: string; file: File }[],
  onProgress: (text: string) => void,
) {
  await requireShopAccess();
  const identity = cacheOwner();
  if (designs.length) {
    if (!photoServiceReady)
      throw new Error('Private design storage is not connected. The order has not been saved.');
    const version = await fetch(`${env.VITE_MEASUREMENTS_API_URL}/control-version`, {
      cache: 'no-store',
    });
    if (!version.ok || !(await version.json()).features?.includes('order-designs-v1'))
      throw new Error(
        'The photo Worker needs the design-storage update. Ask the administrator to update it; this order has not been saved.',
      );
    for (let i = 0; i < designs.length; i++) {
      const design = designs[i];
      await uploadImage(
        design.id,
        design.file,
        { customer_id: customerId },
        (p) => onProgress(`Saving design ${i + 1} of ${designs.length} · ${p}%`),
        'designs',
      );
    }
  }
  onProgress('Linking designs and saving the order…');
  const result = checked(
    await client().rpc('save_notebook_order_designs', {
      p_id: id,
      p_customer: customerId,
      p_measurement: measurementId,
      p_date: date,
      p_instructions: instructions.trim(),
      p_designs: designs.map((d) => d.id),
    }),
  ) as Order;
  if (identity === cacheOwner()) {
    updateHistory('orders', customerId, result);
    invalidateAfterWrite([
      ['history', 'orders', customerId],
      ['dashboard'],
      ['report'],
      ['designs', id],
    ]);
    for (const design of designs) seedPhoto(design.id, 'designs', design.file);
  }
  return result;
}

export async function designBatch(page: number) {
  await checkAccess(true);
  await requireShopAccess();
  return checked(
    await client()
      .from('order_designs')
      .select('*')
      .eq('upload_state', 'ready')
      .order('created_at')
      .order('id')
      .range(page * 25, page * 25 + 24),
  ) as import('./model').DesignPhoto[];
}

// Shared query definitions power both React observers and imperative exports/sharing.
export const customersOptions = (search = '', page = 0, archived = false) =>
  readOptions(['customers', search.trim(), page, archived], () =>
    loadCustomers(search, page, archived),
  );
export const customerOptions = (id: string) =>
  readOptions(['customer', id], () => loadGetCustomer(id));
export const historyOptions = <T>(
  table: 'measurements' | 'orders' | 'bills',
  id: string,
  page = 0,
) => readOptions(['history', table, id, page], () => loadHistory<T>(table, id, page));
export const dashboardOptions = () => readOptions(['dashboard', dateToday()], loadDashboard);
export const reportOptions = (start: string, end: string) =>
  readOptions(['report', 'table-v2', start, end], () => loadReport(start, end));
export const designsOptions = (id: string, page = 0) =>
  readOptions(['designs', id, page], () => loadOrderDesigns(id, page));
export const customers = (search = '', page = 0, archived = false) =>
  cachedRead(['customers', search.trim(), page, archived], () =>
    loadCustomers(search, page, archived),
  );
export const getCustomer = (id: string) => cachedRead(['customer', id], () => loadGetCustomer(id));
export const history = <T>(table: 'measurements' | 'orders' | 'bills', id: string, page = 0) =>
  cachedRead(['history', table, id, page], () => loadHistory<T>(table, id, page));
export const dashboard = () => cachedRead(['dashboard', dateToday()], loadDashboard);
export const report = (start: string, end: string) =>
  cachedRead(['report', 'table-v2', start, end], () => loadReport(start, end));
export const orderDesigns = (id: string, page = 0) =>
  cachedRead(['designs', id, page], () => loadOrderDesigns(id, page));
export async function photoBlob(id: string, kind: 'measurements' | 'designs' = 'measurements') {
  const status = await checkAccess();
  // Admin inspection must ALWAYS hit the audited authorization RPC through the Worker.
  if (status.is_admin) return loadPhotoBlob(id, kind);
  return cachedRead(['photo', kind, id], () => loadPhotoBlob(id, kind), PHOTO_TTL);
}

export const financeOptions = () => {
  const month = dateToday().slice(0, 7) + '-01';
  return readOptions(
    ['finance', month],
    async () => checked(await client().rpc('notebook_finance', { p_month: month })) as Finance,
  );
};
export const expenseOptions = (page = 0) =>
  readOptions(['expenses', page], async () => {
    const result = await client()
      .from('expenses')
      .select('*', { count: 'exact' })
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id')
      .range(page * 25, page * 25 + 24);
    checked(result);
    return { rows: result.data as Expense[], count: result.count || 0 };
  });
export async function saveExpense(id: string, date: string, amount: string, note: string) {
  const value = expenseValue(date, amount, note);
  await requireShopAccess();
  const identity = cacheOwner();
  const result = checked(
    await client().rpc('save_notebook_expense', {
      p_id: id,
      p_date: value.date,
      p_amount: value.amount,
      p_note: value.note,
    }),
  ) as Expense;
  if (identity === cacheOwner()) invalidateAfterWrite([['expenses'], ['finance']]);
  return result;
}

export async function updateExpenseAmount(expense: Expense, amount: string) {
  const value = paise(amount);
  if (value <= 0) throw new Error('Enter an expense amount greater than zero.');
  await requireShopAccess();
  const identity = cacheOwner();
  const response = await client().rpc('update_notebook_expense_amount', {
    p_id: expense.id,
    p_amount: value,
    p_expected_amount: expense.amount,
  });
  // Refresh stale lists so closing and reopening the edit dialog loads the new amount.
  if (identity === cacheOwner() && (!response.error || response.error.code === '40001'))
    invalidateAfterWrite([['expenses'], ['finance']]);
  return checked(response) as Expense;
}

export async function deleteExpense(expense: Expense) {
  await requireShopAccess();
  const identity = cacheOwner();
  const response = await client().rpc('delete_notebook_expense', {
    p_id: expense.id,
    p_expected_amount: expense.amount,
  });
  if (identity === cacheOwner() && (!response.error || response.error.code === '40001'))
    invalidateAfterWrite([['expenses'], ['finance']]);
  checked(response);
}

function refreshBill(bill: Bill) {
  invalidateAfterWrite([
    ['history', 'bills', bill.customer_id],
    ['history', 'orders', bill.customer_id],
    ['dashboard'],
    ['report'],
    ['finance'],
  ]);
}
export async function updateBill(
  bill: Bill,
  change: string,
  date: string,
  items: BillItem[],
  discount: number,
  advance: number,
) {
  await requireShopAccess();
  const identity = cacheOwner();
  const response = await client().rpc('update_notebook_bill', {
    p_id: bill.id,
    p_expected_revision: bill.revision || 1,
    p_change: change,
    p_date: date,
    p_items: items.map((i) => ({ description: i.description.trim(), amount: i.amount })),
    p_discount: discount,
    p_advance: advance,
  });
  if (identity === cacheOwner()) refreshBill(bill);
  return checked(response) as Bill;
}
export async function deleteBill(bill: Bill) {
  await requireShopAccess();
  const identity = cacheOwner();
  const response = await client().rpc('delete_notebook_bill', {
    p_id: bill.id,
    p_expected_revision: bill.revision || 1,
  });
  if (identity === cacheOwner()) refreshBill(bill);
  checked(response);
}
