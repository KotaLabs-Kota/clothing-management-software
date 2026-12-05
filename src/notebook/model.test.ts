import { describe, it, expect } from 'vitest';
import { paise, totals, validateCustomer, safeCSV, orderText } from './model';
describe('notebook domain', () => {
  it('normalizes Indian mobile numbers and requires a name', () => {
    expect(validateCustomer(' Priya ', '+91 98765 43210')).toEqual({
      name: 'Priya',
      phone: '9876543210',
    });
    expect(() => validateCustomer('', '9876543210')).toThrow();
    expect(() => validateCustomer('A', '123')).toThrow();
  });
  it('uses integer paise without rounding surprises', () => {
    expect(paise('10.01')).toBe(1001);
    expect(paise('0.1')).toBe(10);
    expect(() => paise('1.001')).toThrow();
    expect(() => paise('-1')).toThrow();
    expect(() => paise('Infinity')).toThrow();
  });
  it('calculates itemised bill totals and rejects excessive advances/discounts', () => {
    const work = [
      { description: 'Stitching', amount: 50000 },
      { description: 'Stretching', amount: 10000 },
      { description: 'Textile work', amount: 20000 },
      { description: 'Other work', amount: 10000 },
    ];
    expect(totals(work, 0, 20000)).toEqual({ subtotal: 90000, total: 90000, balance: 70000 });
    expect(() => totals(work, 100000, 0)).toThrow();
    expect(() => totals(work, 10000, 90000)).toThrow();
    expect(() => totals([], 0, 0)).toThrow();
  });
  it('accepts up to 10 custom bill items and rejects an eleventh', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({
      description: `Service ${i + 1}`,
      amount: 10000,
    }));
    expect(totals(items, 0, 0).total).toBe(100000);
    expect(() => totals([...items, items[0]], 0, 0)).toThrow('1 and 10');
  });
  it('neutralizes spreadsheet formulas including whitespace prefixes', () => {
    const value = safeCSV([{ Name: ' =CMD()', Phone: '+919876543210', Notes: 'a,"b"' }]);
    expect(value).toContain("' =CMD()");
    expect(value).toContain("'+919876543210");
    expect(value).toContain('a,""b""');
  });
  it('uses the measurement instruction when order notes are empty', () => {
    const text = orderText({ customer_code: 'KL-1' }, '2026-11-28', '  ');
    expect(text).toContain('Please follow the attached measurement photograph.');
    expect(text).toMatch(/^VASTRA — ORDER/);
    expect(text).not.toMatch(/Customer:|Mobile:|KOTALABS/i);
  });
  it('builds an arbitrary-recipient message without claiming delivery', () => {
    const text = orderText({ customer_code: 'KL-1' }, '2026-11-28', 'Keep slightly loose');
    expect(text).toMatch(/^VASTRA — ORDER\n/);
    expect(text).toContain('Customer ID: KL-1');
    expect(text).toContain('Order date: 2026-11-28');
    expect(text).not.toMatch(/KOTALABS|Customer:|Mobile:/i);
    expect(text).toContain('Keep slightly loose');
    expect(text).toContain('Measurement photograph attached');
    expect(text).not.toContain('Sent');
  });
});
