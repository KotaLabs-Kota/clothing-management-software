import { z } from 'zod';
import type { Data } from './types';
const short = z.string().max(300),
  id = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
  stamp = z.iso.datetime({ offset: true });
const base = { id, createdAt: stamp, updatedAt: stamp, deleted: z.boolean().optional() };
const field = z.object({
  label: z.string().trim().min(1).max(40),
  value: z
    .string()
    .max(20)
    .refine((v) => !v || (Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 1000)),
  required: z.boolean(),
});
const customer = z.object({
  ...base,
  name: z.string().min(1).max(120),
  phone: z.string().regex(/^[6-9]\d{9}$/),
  address: short,
  notes: z.string().max(2000),
});
const measurement = z.object({
  ...base,
  customerId: id,
  garmentType: z.string().min(1).max(120),
  unit: z.enum(['in', 'cm']),
  date: z.iso.date(),
  fields: z.array(field).min(1).max(50),
  notes: z.string().max(2000),
  source: z.enum(['manual', 'bill']).optional(),
  billId: id.optional(),
  previousId: id.optional(),
});
const order = z.object({
  ...base,
  customerId: id,
  measurementId: id,
  garmentType: z.string().min(1).max(120),
  tailorId: z.string().max(100),
  status: z.enum([
    'New',
    'Measurements Completed',
    'Sent to Tailor',
    'Stitching in Progress',
    'Ready',
    'Delivered',
  ]),
  orderDate: z.string().max(40),
  deliveryDate: z.iso.date(),
  instructions: z.string().max(2000),
});
const tailor = z.object({
  ...base,
  name: z.string().min(1).max(120),
  phone: z.string().regex(/^[6-9]\d{9}$/),
  specialty: z.string().max(150),
});
const settings = z.object({
  ...base,
  id: z.literal('business'),
  businessName: z.string().min(1).max(120),
  templates: z
    .array(
      z.object({
        garment: z.string().min(1).max(120),
        fields: z
          .array(z.object({ label: z.string().min(1).max(40), required: z.boolean() }))
          .min(1)
          .max(50),
      }),
    )
    .min(1)
    .max(30),
});
export const backupSchema = z.object({
  app: z.literal('kotalabs'),
  version: z.literal(1),
  exportedAt: stamp,
  demo: z.boolean(),
  data: z.object({
    customers: z.array(customer).max(100000),
    measurements: z.array(measurement).max(500000),
    orders: z.array(order).max(500000),
    tailors: z.array(tailor).max(10000),
    settings: z.array(settings).max(1),
  }),
});
export function parseBackup(input: unknown) {
  const result = backupSchema.safeParse(input);
  if (!result.success)
    throw new Error(
      `Invalid backup: ${result.error.issues[0]?.path.join('.')} — ${result.error.issues[0]?.message}`,
    );
  for (const [name, records] of Object.entries(result.data.data)) {
    if (new Set(records.map((r) => r.id)).size !== records.length)
      throw new Error(`Duplicate record IDs in ${name}.`);
  }
  return result.data;
}
export function verifyReferences(imported: Data, current: Data) {
  const customers = new Set([...current.customers, ...imported.customers].map((c) => c.id)),
    measures = new Map([...imported.measurements, ...current.measurements].map((m) => [m.id, m])),
    tailors = new Set([...current.tailors, ...imported.tailors].map((t) => t.id));
  const phoneOwners = new Map(current.customers.map((c) => [c.phone, c.id]));
  for (const c of imported.customers) {
    const owner = phoneOwners.get(c.phone);
    if (owner && owner !== c.id)
      throw new Error(
        `Phone ${c.phone} belongs to a different customer ID. Resolve duplicate IDs in the backup before restoring.`,
      );
    phoneOwners.set(c.phone, c.id);
  }
  for (const m of imported.measurements)
    if (!customers.has(m.customerId))
      throw new Error(`Missing customer for measurement ${m.id}. Restore the full backup.`);
  for (const o of imported.orders)
    if (
      !customers.has(o.customerId) ||
      !measures.has(o.measurementId) ||
      (o.tailorId && !tailors.has(o.tailorId)) ||
      measures.get(o.measurementId)?.customerId !== o.customerId
    )
      throw new Error(`Missing related record for order ${o.id}. Restore the full backup.`);
}
export function csv(rows: Record<string, unknown>[]) {
  if (!rows.length) return '';
  const keys = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    let s = typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
    if (/^[=+@\-\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return [
    keys.map(escape).join(','),
    ...rows.map((row) => keys.map((k) => escape(row[k])).join(',')),
  ].join('\r\n');
}
