import type { Field } from './types';
export interface ParsedBill {
  name: string;
  phone: string;
  garment: string;
  date: string;
  notes: string;
  fields: Field[];
}
export function parseBill(text: string): ParsedBill {
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const phoneMatch = text.match(/(?:\+?91[\s-]?)?([6-9](?:[\s-]?\d){9})(?!\d)/);
  const nameLine = lines.find((l) => /^(?:customer\s*(?:name)?|name)\s*[:\-]/i.test(l));
  const name = nameLine?.replace(/^(?:customer\s*(?:name)?|name)\s*[:\-]\s*/i, '').trim() || '';
  const labels = [
    'Length',
    'Height',
    'Chest',
    'Waist',
    'Shoulder',
    'Sleeve',
    'Neck',
    'Hip',
    'Inseam',
    'Thigh',
    'Bottom',
  ];
  const fields: Field[] = [];
  for (const label of labels) {
    const match = text.match(
      new RegExp(`\\b${label}\\b\\s*[:=\\-]?\\s*(\\d{1,3}(?:[.,]\\d{1,3})?)`, 'i'),
    );
    if (match) fields.push({ label, value: match[1].replace(',', '.'), required: false });
  }
  const garment = text.match(/\b(shirt|pant|kurta|suit|blazer)\b/i)?.[1] || 'Shirt';
  const dateMatch = text.match(/\b(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})\b/);
  let date = '';
  if (dateMatch) {
    const [, day, month, year] = dateMatch;
    const candidate = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    if (
      !Number.isNaN(Date.parse(candidate)) &&
      new Date(candidate).toISOString().slice(0, 10) === candidate
    )
      date = candidate;
  }
  const notes = lines
    .filter((l) => /^(?:notes?|instructions?)\s*[:\-]/i.test(l))
    .map((l) => l.replace(/^[^:\-]+[:\-]\s*/, ''))
    .join('\n');
  return {
    name,
    phone: phoneMatch?.[1].replace(/\D/g, '') || '',
    garment: garment[0].toUpperCase() + garment.slice(1).toLowerCase(),
    date,
    notes,
    fields,
  };
}
