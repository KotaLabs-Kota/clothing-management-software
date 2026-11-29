import { describe, it, expect } from 'vitest';
import { phoneDigits, validPhone, validateFields, orderMessage, defaultTemplates } from './types';
import { parseBill } from './ocr';
import { parseBackup, verifyReferences, csv } from './backup';
import { seed } from './seed';
describe('Indian customer phones', () => {
  it('normalizes country codes, spaces and punctuation', () => {
    expect(phoneDigits('+91 98765-43210')).toBe('9876543210');
    expect(validPhone('+91 98765 43210')).toBe(true);
  });
  it('rejects invalid or incomplete numbers', () => {
    for (const n of ['1234', '1234567890', '98765432100', '']) expect(validPhone(n)).toBe(false);
  });
});
describe('measurement validation and history payloads', () => {
  it('provides length, height and five configurable fields', () => {
    for (const t of defaultTemplates) {
      expect(t.fields).toHaveLength(7);
      expect(t.fields.slice(0, 2).map((f) => f.label)).toEqual(['Length', 'Height']);
    }
  });
  it('rejects missing required, negative, nonfinite, duplicate and oversized values', () => {
    for (const value of ['', '-4', 'NaN', 'Infinity', '1001'])
      expect(() => validateFields([{ label: 'Chest', value, required: true }])).toThrow();
    expect(() =>
      validateFields([
        { label: 'Chest', value: '38', required: false },
        { label: 'chest ', value: '40', required: false },
      ]),
    ).toThrow();
  });
  it('accepts decimal measurements and optional empty fields', () => {
    expect(() =>
      validateFields([
        { label: 'Chest', value: '38.5', required: true },
        { label: 'Neck', value: '', required: false },
      ]),
    ).not.toThrow();
  });
  it('creates a complete WhatsApp handoff', () => {
    const d = seed(),
      msg = orderMessage(d.customers[0], d.measurements[0], d.orders[0]);
    expect(msg).toContain('Rahul Sharma');
    expect(msg).toContain('Chest: 38 inches');
    expect(msg).toContain('9876543210');
    expect(msg).toContain('Special Instructions:');
  });
});
describe('OCR parsing (review required)', () => {
  it('extracts labelled printed values without inventing missing details', () => {
    const b = parseBill(
      'Customer Name: Rahul Sharma\nMobile: +91 98765 43210\nShirt\nChest: 38.5\nWaist 34\nLength - 30\nDate: 18/03/2025\nNotes: Blue fabric',
    );
    expect(b).toMatchObject({
      name: 'Rahul Sharma',
      phone: '9876543210',
      garment: 'Shirt',
      date: '2025-03-18',
      notes: 'Blue fabric',
    });
    expect(b.fields).toContainEqual({ label: 'Chest', value: '38.5', required: false });
  });
  it('leaves unreadable values empty for employee verification', () => {
    const b = parseBill('old handwritten invoice\nChest: ??\n18/99/2025');
    expect(b.phone).toBe('');
    expect(b.name).toBe('');
    expect(b.fields).toHaveLength(0);
    expect(b.date).toBe('');
  });
});
describe('backups', () => {
  const payload = () => ({
    app: 'kotalabs',
    version: 1,
    exportedAt: new Date().toISOString(),
    demo: true,
    data: seed(),
  });
  it('round-trips a complete sample backup', () => {
    expect(parseBackup(JSON.parse(JSON.stringify(payload()))).data.customers).toHaveLength(8);
  });
  it('rejects malformed records and impossible measurement values', () => {
    const p = payload();
    p.data.measurements[0].fields[0].value = '-200';
    expect(() => parseBackup(p)).toThrow(/not a valid KotaLabs shop backup/);
  });
  it('rejects unknown backup formats', () => {
    expect(() => parseBackup({ version: 99 })).toThrow();
  });
  it('rejects conflicting phone IDs and broken references', () => {
    const d = seed();
    const imported = structuredClone(d);
    imported.customers[0].id = 'CUS-conflict';
    expect(() => verifyReferences(imported, d)).toThrow(/Phone/);
    const m = seed();
    m.measurements[0].customerId = 'MISSING';
    expect(() =>
      verifyReferences(m, {
        customers: [],
        measurements: [],
        orders: [],
        tailors: [],
        settings: [],
      }),
    ).toThrow(/Missing customer/);
  });
  it('escapes CSV quotes and neutralizes spreadsheet formula injection', () => {
    const output = csv([{ name: '=CMD()', notes: 'a,"b"' }]);
    expect(output).toContain('"\'=CMD()"');
    expect(output).toContain('"a,""b"""');
  });
});
