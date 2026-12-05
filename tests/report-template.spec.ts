import { test, expect } from '@playwright/test';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { setup, customerId } from './notebook-fixture';

test('PDF report has four compact columns, real order IDs and repeated headers across pages', async ({
  page,
}) => {
  const store = await setup(page);
  for (let i = 1; i <= 40; i++) {
    store.orders.push({
      id: `order-${i}`,
      customer_id: customerId,
      order_number: `ORD-${String(i).padStart(10, '0')}`,
      order_date: '2026-12-01',
      instructions: 'Private stitching notes not wanted in the PDF',
    });
  }
  store.bills.push({
    id: 'bill-1',
    customer_id: customerId,
    order_id: 'order-1',
    bill_number: 'BILL-0000000001',
    bill_date: '2026-12-03',
    total_amount: 250000,
    advance_amount: 50000,
    balance_amount: 200000,
    bill_items: [{ description: 'Unneeded work description' }],
  });
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.fillText;
    (window as any).reportDrawn = [];
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      (window as any).reportDrawn.push({ text, x, y });
      original.call(this, text, x, y);
    };
  });
  await page.goto('/#Reports');
  await page.getByLabel('Start date', { exact: true }).fill('2026-12-01');
  await page.getByLabel('End date', { exact: true }).fill('2026-12-03');
  await page.getByRole('button', { name: 'Show records', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: '40 records · 2026-12-01 to 2026-12-03', exact: true }),
  ).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDF report', exact: true }).click();
  const bytes = await readFile((await (await download).path())!);
  expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
  expect(bytes.toString('latin1')).toMatch(/\/Count 2\b/);
  const drawn: { text: string; x: number; y: number }[] = await page.evaluate(
    () => (window as any).reportDrawn,
  );
  for (const header of ['Order ID', 'Customer name', 'Price', 'Date']) {
    expect(drawn.filter((line) => line.text === header)).toHaveLength(2);
  }
  for (let i = 1; i <= 40; i++) {
    expect(drawn.filter((line) => line.text === `ORD-${String(i).padStart(10, '0')}`)).toHaveLength(
      1,
    );
  }
  expect(drawn.filter((line) => line.text === '₹2,500.00')).toHaveLength(2);
  expect(drawn.filter((line) => line.text === 'Total')).toHaveLength(1);
  expect(drawn.filter((line) => line.text === '—')).toHaveLength(39);
  const text = drawn.map((line) => line.text).join('\n');
  expect(text).not.toMatch(
    /9876543210|Private stitching notes|Unneeded work description|KL-00000001|Advance|Balance/,
  );
  await mkdir('artifacts', { recursive: true });
  await writeFile('artifacts/vastra-table-report.pdf', bytes);
});

test('PDF is disabled for customers with no orders or bills', async ({ page }) => {
  await setup(page);
  await page.goto('/#Reports');
  await page.getByRole('button', { name: 'Show records', exact: true }).click();
  await expect(page.getByRole('button', { name: 'PDF report', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'CSV report', exact: true })).toBeEnabled();
});
