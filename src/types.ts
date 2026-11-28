export type Collection = 'customers' | 'measurements' | 'orders' | 'tailors' | 'settings';
export interface Base {
  id: string;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}
export interface Customer extends Base {
  name: string;
  phone: string;
  address: string;
  notes: string;
}
export interface Field {
  label: string;
  value: string;
  required: boolean;
}
export interface Measurement extends Base {
  customerId: string;
  garmentType: string;
  unit: 'in' | 'cm';
  date: string;
  fields: Field[];
  notes: string;
  source?: 'manual' | 'bill';
  billId?: string;
  previousId?: string;
}
export const statuses = [
  'New',
  'Measurements Completed',
  'Sent to Tailor',
  'Stitching in Progress',
  'Ready',
  'Delivered',
] as const;
export type OrderStatus = (typeof statuses)[number];
export interface Order extends Base {
  customerId: string;
  measurementId: string;
  garmentType: string;
  tailorId: string;
  status: OrderStatus;
  orderDate: string;
  deliveryDate: string;
  instructions: string;
}
export interface Tailor extends Base {
  name: string;
  phone: string;
  specialty: string;
}
export interface Template {
  garment: string;
  fields: { label: string; required: boolean }[];
}
export interface Settings extends Base {
  businessName: string;
  templates: Template[];
}
export type Entity = Customer | Measurement | Order | Tailor | Settings;
export interface Data {
  customers: Customer[];
  measurements: Measurement[];
  orders: Order[];
  tailors: Tailor[];
  settings: Settings[];
}
export const garments = ['Shirt', 'Pant', 'Kurta', 'Suit', 'Blazer', 'Other'];
export const defaultTemplates: Template[] = garments.map((garment) => ({
  garment,
  fields: [
    'Length',
    'Height',
    ...(garment === 'Pant'
      ? ['Waist', 'Hip', 'Inseam', 'Thigh', 'Bottom']
      : ['Chest', 'Waist', 'Shoulder', 'Sleeve', 'Neck']),
  ].map((label, i) => ({ label, required: i < 2 })),
}));
export const today = () => new Date().toLocaleDateString('en-CA');
export const now = () => new Date().toISOString();
// Preserve all UUID entropy; a 32-bit truncated ID is unsafe at 20,000+ records.
export const uid = (prefix: string) => `${prefix}-${crypto.randomUUID().toUpperCase()}`;
export const base = (prefix: string) => ({ id: uid(prefix), createdAt: now(), updatedAt: now() });
export const phoneDigits = (phone: string) => {
  const n = phone.replace(/\D/g, '');
  return n.length === 12 && n.startsWith('91') ? n.slice(2) : n;
};
export const validPhone = (phone: string) => /^[6-9]\d{9}$/.test(phoneDigits(phone));
export const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase();
export const formatDate = (date: string, opts?: Intl.DateTimeFormatOptions) =>
  date
    ? new Date(date).toLocaleDateString(
        'en-IN',
        opts ?? { day: 'numeric', month: 'short', year: 'numeric' },
      )
    : '—';
export function shortId(id: string) {
  const [prefix, ...parts] = id.split('-');
  const key = parts.join('-');
  return key.length > 20 ? `${prefix}-${key.slice(0, 13)}` : id;
}
export const displayId = (id: string) => shortId(id).replace(/^CUS-/, 'KL-');
export function validateFields(fields: Field[]) {
  if (!fields.length || fields.length > 50)
    throw new Error('Use between 1 and 50 measurement fields.');
  const labels = fields.map((f) => f.label.trim().toLowerCase());
  if (labels.some((x) => !x || x.length > 40) || new Set(labels).size !== labels.length)
    throw new Error('Measurement names must be unique and not empty.');
  for (const f of fields)
    if (
      (f.required && !f.value.trim()) ||
      (f.value.trim() &&
        (!Number.isFinite(Number(f.value)) || Number(f.value) <= 0 || Number(f.value) > 1000))
    )
      throw new Error(`Enter a valid ${f.label} measurement (greater than 0, up to 1000).`);
}
export function orderMessage(customer: Customer, measurement: Measurement, order?: Order) {
  return `CUSTOMER ORDER DETAILS\n\nCustomer Name: ${customer.name}\nMobile: ${customer.phone}\nCustomer ID: ${customer.id}\n\nGarment: ${measurement.garmentType}\n${measurement.fields
    .filter((f) => f.value)
    .map((f) => `${f.label}: ${f.value} ${measurement.unit === 'in' ? 'inches' : 'cm'}`)
    .join(
      '\n',
    )}\n\nSpecial Instructions:\n${order?.instructions || measurement.notes || 'None'}${order?.deliveryDate ? `\nDelivery: ${formatDate(order.deliveryDate)}` : ''}\n\nPlease prepare according to the measurements and design attached.`;
}
