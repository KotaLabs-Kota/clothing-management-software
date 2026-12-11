import { phoneDigits } from '../types';
export const dateToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export type Customer = {
  id: string;
  owner_id: string;
  customer_code: string;
  name: string;
  phone: string;
  address: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};
export type Measurement = {
  id: string;
  customer_id: string;
  image_key: string;
  measurement_date: string;
  notes: string;
  created_at: string;
  upload_state: 'pending' | 'ready';
};
export type DesignPhoto = {
  id: string;
  customer_id: string;
  order_id: string | null;
  position: number;
  content_type: 'image/jpeg' | 'image/png';
  upload_state: 'pending' | 'ready';
  created_at: string;
};
export type Order = {
  id: string;
  customer_id: string;
  measurement_id: string;
  order_number: string;
  order_date: string;
  instructions: string;
  status: string;
  created_at: string;
};
export type BillItem = { id?: string; position?: number; description: string; amount: number };
export type Bill = {
  revision?: number;
  id: string;
  customer_id: string;
  order_id: string | null;
  bill_number: string;
  bill_date: string;
  subtotal: number;
  discount: number;
  total_amount: number;
  advance_amount: number;
  balance_amount: number;
  created_at: string;
  bill_items: BillItem[];
};
export type Person = { name: string; phone: string; customer_code: string };
export type ReportRow = {
  order_number: string;
  customer: string;
  mobile: string;
  customer_code: string;
  activity_date: string;
  order_date: string;
  bill_number: string;
  description: string;
  total: number;
  advance: number;
  balance: number;
  kind: 'Bill' | 'Order' | 'Customer';
};
export function validateCustomer(name: string, phone: string) {
  const number = phoneDigits(phone);
  if (!name.trim() || name.trim().length > 120)
    throw new Error('Enter a full name (up to 120 characters).');
  if (!/^[6-9]\d{9}$/.test(number)) throw new Error('Enter a valid 10-digit Indian mobile number.');
  return { name: name.trim(), phone: number };
}
export function paise(value: string) {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value.trim()))
    throw new Error('Enter a valid amount with at most two decimal places.');
  const [r, p = ''] = value.trim().split('.');
  return Number(r) * 100 + Number(p.padEnd(2, '0'));
}
export const money = (amount: number) =>
  `₹${(amount / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export function totals(items: BillItem[], discount: number, advance: number) {
  if (
    !items.length ||
    items.length > 10 ||
    items.some(
      (i) =>
        !i.description.trim() ||
        i.description.length > 300 ||
        !Number.isSafeInteger(i.amount) ||
        i.amount < 0 ||
        i.amount > 999999999,
    )
  )
    throw new Error('Add between 1 and 10 work items with valid amounts.');
  const subtotal = items.reduce((s, i) => s + i.amount, 0);
  if (
    !Number.isSafeInteger(discount) ||
    !Number.isSafeInteger(advance) ||
    discount < 0 ||
    discount > subtotal ||
    advance < 0 ||
    advance > subtotal - discount
  )
    throw new Error('Discount cannot exceed the subtotal, and advance cannot exceed the total.');
  return { subtotal, total: subtotal - discount, balance: subtotal - discount - advance };
}
export function orderText(
  customer: Pick<Person, 'customer_code'>,
  date: string,
  instructions: string,
) {
  return `VASTRA — ORDER\nCustomer ID: ${customer.customer_code}\nOrder date: ${date}\n\nInstructions:\n${instructions.trim() || 'Please follow the attached measurement photograph.'}\n\nMeasurement photograph attached.${'\nPlease confirm the stitching details before starting.'}`;
}
export function safeCSV(rows: Record<string, unknown>[]) {
  if (!rows.length) return '\ufeff';
  const keys = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    let s = String(v ?? '');
    if (/^[\s]*[=+@\-]/.test(s) || /^[\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  return (
    '\ufeff' +
    [keys.map(cell).join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join(
      '\r\n',
    )
  );
}

export type Expense = { id: string; expense_date: string; amount: number; note: string };
export type Finance = {
  income: number;
  expenses: number;
  profit: number;
  months: { month: string; amount: number }[];
};
export function expenseValue(date: string, amount: string, note: string) {
  const parsed = new Date(date + 'T12:00:00Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    date < '1900-01-01' ||
    date > '2100-12-31' ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  )
    throw new Error('Choose a valid expense date.');
  const value = paise(amount);
  if (value <= 0) throw new Error('Enter an expense amount greater than zero.');
  if (note.trim().length > 1000) throw new Error('Keep the note within 1,000 characters.');
  return { date, amount: value, note: note.trim() };
}
export function reportTotal(rows: ReportRow[]) {
  return rows.filter((r) => r.kind === 'Bill').reduce((total, row) => total + row.total, 0);
}
