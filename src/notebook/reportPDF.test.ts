import { describe, expect, it } from 'vitest';
import { reportTableRows } from './reportPDF';
import { reportTotal } from './model';
import type { ReportRow } from './model';
const order: ReportRow = {
  order_number: 'ORD-0000000001',
  customer: 'Priya',
  mobile: '9876543210',
  customer_code: 'KL-1',
  activity_date: '2026-12-03',
  order_date: '2026-12-01',
  bill_number: '',
  description: 'Private instructions',
  total: 0,
  advance: 0,
  balance: 0,
  kind: 'Order',
};
describe('compact report columns', () => {
  it('uses real order numbers, hides unpriced amounts and omits extra details', () => {
    expect(reportTableRows([order])).toEqual([
      {
        order: 'ORD-0000000001',
        customer: 'Priya',
        price: '—',
        date: '2026-12-01',
      },
    ]);
  });
  it('shows the final billed price, including a genuine zero-price bill', () => {
    const bill: ReportRow = { ...order, kind: 'Bill', total: 12345, bill_number: 'BILL-1' };
    expect(reportTableRows([bill])[0]).toEqual({
      order: order.order_number,
      customer: 'Priya',
      price: '₹123.45',
      date: order.order_date,
    });
    expect(reportTableRows([{ ...bill, total: 0 }])[0].price).toBe('₹0.00');
  });
  it('sorts by displayed date and then order ID without changing the input', () => {
    const rows = [
      { ...order, order_number: 'ORD-10' },
      { ...order, order_number: 'ORD-2' },
      { ...order, order_number: 'ORD-1', order_date: '2026-12-02' },
    ];
    expect(reportTableRows(rows).map((r) => r.order)).toEqual(['ORD-2', 'ORD-10', 'ORD-1']);
    expect(rows[0].order_number).toBe('ORD-10');
  });
  it('keeps standalone bills using their bill number/date and excludes customer-only activity', () => {
    expect(
      reportTableRows([
        {
          ...order,
          kind: 'Bill',
          order_number: '',
          order_date: '',
          bill_number: 'BILL-1',
          total: 50000,
        },
        { ...order, kind: 'Customer', order_number: '', order_date: '' },
      ]),
    ).toEqual([
      { order: 'BILL-1', customer: 'Priya', price: '₹500.00', date: order.activity_date },
    ]);
  });
});

it('sums only final bill totals without counting unbilled orders or customers', () => {
  expect(
    reportTotal([
      { ...order, kind: 'Bill', total: 15000 },
      { ...order, total: 50000 },
      { ...order, kind: 'Customer', total: 50000 },
    ]),
  ).toBe(15000);
});
