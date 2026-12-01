import { test, expect } from '@playwright/test';
import { setup, customerId, photoId } from './notebook-fixture';
const orderId = '44444444-4444-4444-8444-444444444444';
function order() {
  return {
    id: orderId,
    customer_id: customerId,
    measurement_id: photoId,
    order_number: 'ORD-TEST',
    order_date: '2026-11-30',
    instructions: 'Original work',
    status: 'saved',
    created_at: new Date().toISOString(),
  };
}
function bill() {
  return {
    id: '55555555-5555-4555-8555-555555555555',
    customer_id: customerId,
    order_id: orderId,
    bill_number: 'BILL-ORIGINAL',
    bill_date: '2026-11-30',
    subtotal: 50000,
    discount: 0,
    total_amount: 50000,
    advance_amount: 10000,
    balance_amount: 40000,
    created_at: new Date().toISOString(),
    bill_items: [{ description: 'Original stitching', amount: 50000 }],
  };
}
test('Done orders open the original bill and never create another bill', async ({ page }) => {
  const store = await setup(page);
  store.orders.push(order());
  store.bills.push(bill());
  let saves = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_notebook_bill')) saves++;
  });
  await page.goto('/#Create%20Bill');
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  const orders = page.getByRole('combobox', { name: 'Link an order (optional)', exact: true });
  await expect(orders.locator('option', { hasText: 'Done — View bill' })).toHaveCount(1);
  await orders.selectOption(orderId);
  await expect(
    page.getByText('This order is Done. Here is its saved bill.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('BILL-ORIGINAL · 2026-11-30', { exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Original stitching', exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Save bill & prepare PDF', exact: true }),
  ).toHaveCount(0);
  expect(saves).toBe(0);
  expect(store.bills).toHaveLength(1);
});
test('a stale unbilled list opens the saved bill if another device billed the order first', async ({
  page,
}) => {
  const store = await setup(page);
  store.orders.push(order());
  await page.goto('/#Create%20Bill');
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  const orders = page.getByRole('combobox', { name: 'Link an order (optional)', exact: true });
  await expect(orders.locator('option', { hasText: 'Not billed' })).toHaveCount(1);
  await orders.selectOption(orderId);
  await page.getByLabel('Amount 1 (₹)', { exact: true }).fill('999');
  store.bills.push(bill());
  await page.getByRole('button', { name: 'Save bill & prepare PDF', exact: true }).click();
  await expect(
    page.getByText('This order is Done. Here is its saved bill.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Original stitching', exact: true })).toBeVisible();
  expect(store.bills).toHaveLength(1);
  expect(store.bills[0].subtotal).toBe(50000);
});
test('saving an unbilled order updates its Done status when the list is reopened', async ({
  page,
}) => {
  const store = await setup(page);
  store.orders.push(order());
  await page.goto('/#Create%20Bill');
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  await page
    .getByRole('combobox', { name: 'Link an order (optional)', exact: true })
    .selectOption(orderId);
  await page.getByLabel('Amount 1 (₹)', { exact: true }).fill('500');
  await page.getByRole('button', { name: 'Save bill & prepare PDF', exact: true }).click();
  await expect(page.getByText('Bill saved to your shop records.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'New bill', exact: true }).click();
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  await expect(
    page
      .getByRole('combobox', { name: 'Link an order (optional)', exact: true })
      .locator('option', { hasText: 'Done — View bill' }),
  ).toHaveCount(1);
  expect(store.bills).toHaveLength(1);
});
