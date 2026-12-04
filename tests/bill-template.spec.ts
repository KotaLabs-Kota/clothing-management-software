import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { setup } from './notebook-fixture';

test('Create Bill allows up to 10 custom items and enables Add again after removal', async ({
  page,
}) => {
  await setup(page);
  await page.goto('/#Create%20Bill');
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  const add = page.getByRole('button', { name: 'Add work item', exact: true });
  for (let i = 1; i < 10; i++) await add.click();
  await expect(page.getByLabel('Work description 10', { exact: true })).toBeVisible();
  await expect(add).toBeDisabled();
  await expect(page.getByLabel('Work description 11', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove work item 10', exact: true }).click();
  await expect(add).toBeEnabled();
});

for (const count of [3, 10, 50]) {
  test(`invoice template renders ${count} items without dropping text or overlapping the footer`, async ({
    page,
  }) => {
    test.skip(
      process.env.TEST_BUILT_PWA === '1',
      'Direct renderer inspection uses the development module.',
    );
    await setup(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Your shop, at a glance' })).toBeVisible();
    const result = await page.evaluate(async (count) => {
      const modulePath = '/src/notebook/billPDF.ts';
      const { billPDF } = await import(/* @vite-ignore */ modulePath);
      const drawn: { text: string; x: number; y: number }[] = [];
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (value, x, y) {
        drawn.push({ text: value, x, y });
        original.call(this, value, x, y);
      };
      try {
        const bill_items = Array.from({ length: count }, (_, i) => ({
          description:
            count === 50
              ? `Long service ${i + 1}: ${'सिलाई and alterations '.repeat(10)}`
              : ['Stitching', 'Tailor service', 'Shirts cutting', 'Stretching'][i % 4] +
                ` ${i + 1}`,
          amount: (i + 1) * 10000,
        }));
        const subtotal = bill_items.reduce((sum, item) => sum + item.amount, 0);
        const blob: Blob = await billPDF(
          {
            id: 'sample',
            bill_number: 'BILL-000000001',
            bill_date: '2026-12-01',
            bill_items,
            subtotal,
            discount: 5000,
            total_amount: subtotal - 5000,
            advance_amount: 10000,
            balance_amount: subtotal - 15000,
          },
          { name: 'Babu rao', phone: '9123456789', customer_code: 'KL-00000003' },
        );
        const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
        return { bytes, drawn };
      } finally {
        CanvasRenderingContext2D.prototype.fillText = original;
      }
    }, count);
    const bytes = Buffer.from(result.bytes);
    expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
    const pages = Number(bytes.toString('latin1').match(/\/Count (\d+)/)?.[1]);
    if (count <= 10) expect(pages).toBe(1);
    else expect(pages).toBeGreaterThan(1);
    for (const label of [
      'INVOICE',
      'Invoice Number:',
      'Invoice Date:',
      'Description',
      'Quantity',
      'Unit Price',
      'Amount',
      'Subtotal',
      'Discount',
      'Total',
      'Advance paid',
      'Balance due',
      'Designed by KotaLabs',
    ]) {
      expect(result.drawn.some((line) => line.text === label)).toBe(true);
    }
    const quantities = result.drawn.filter((line) => line.x === 570 && line.text === '1');
    expect(quantities).toHaveLength(count);
    expect(result.drawn.filter((line) => line.y > 1485 && line.y < 1510)).toHaveLength(0);
    await mkdir('artifacts', { recursive: true });
    await writeFile(`artifacts/vastra-invoice-${count}-items.pdf`, bytes);
  });
}
