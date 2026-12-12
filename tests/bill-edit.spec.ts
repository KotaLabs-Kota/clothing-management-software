import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { setup, customerId, photoId } from './notebook-fixture';
const orderId = '44444444-4444-4444-8444-444444444444';
async function seed(page: Page) {
  const store = await setup(page);
  const date = store.customers[0].created_at.slice(0, 10);
  store.orders.push({
    id: orderId,
    customer_id: customerId,
    measurement_id: photoId,
    order_number: 'ORD-EDIT',
    order_date: date,
    instructions: 'Keep original',
    created_at: date,
  });
  store.bills.push({
    id: '55555555-5555-4555-8555-555555555555',
    revision: 1,
    customer_id: customerId,
    order_id: orderId,
    bill_number: 'BILL-EDIT',
    bill_date: date,
    subtotal: 50000,
    discount: 0,
    total_amount: 50000,
    advance_amount: 10000,
    balance_amount: 40000,
    created_at: date,
    bill_items: [{ description: 'Original stitching', amount: 50000 }],
  });
  await page.goto('/#Customers/' + customerId);
  await page.getByRole('button', { name: 'Bills', exact: true }).click();
  await page.getByRole('button', { name: 'View / share bill', exact: true }).click();
  return store;
}
test('edit saved bill adds items/prices, replaces PDF, refreshes totals and deletion reopens linked order', async ({
  page,
}) => {
  const store = await seed(page);
  await page.getByRole('button', { name: 'Download PDF bill', exact: true }).waitFor();
  const firstDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF bill', exact: true }).click();
  const oldBytes = await readFile((await (await firstDownload).path())!);
  await page.getByRole('button', { name: 'Edit bill', exact: true }).click();
  const form = page.getByRole('form', { name: 'Edit saved bill' });
  await form.getByLabel('Amount 1 (₹)', { exact: true }).fill('600');
  await form.getByRole('button', { name: 'Add work item', exact: true }).click();
  await form.getByLabel('Work description 2', { exact: true }).fill('New buttons');
  await form.getByLabel('Amount 2 (₹)', { exact: true }).fill('50');
  await form.getByLabel('Discount (₹, optional)', { exact: true }).fill('10');
  await form.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('cell', { name: 'New buttons', exact: true })).toBeVisible();
  expect(store.bills).toHaveLength(1);
  expect(store.bills[0]).toMatchObject({
    bill_number: 'BILL-EDIT',
    total_amount: 64000,
    balance_amount: 54000,
    revision: 2,
    order_id: orderId,
  });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF bill', exact: true }).click();
  const updated = await readFile((await (await download).path())!);
  expect(updated.subarray(0, 4).toString()).toBe('%PDF');
  expect(updated.equals(oldBytes)).toBe(false);
  await page
    .getByRole('dialog', { name: 'Customer bill', exact: true })
    .getByRole('button', { name: 'Close dialog', exact: true })
    .click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Dashboard', exact: true })
    .click();
  await expect(
    page.locator('.nb-finance-cards > div').filter({ hasText: 'Total stitching' }),
  ).toContainText('640');
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Create Bill', exact: true })
    .click();
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  await page
    .getByRole('combobox', { name: 'Link an order (optional)', exact: true })
    .selectOption(orderId);
  await expect(page.getByRole('cell', { name: 'New buttons', exact: true })).toBeVisible();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Delete bill', exact: true }).click();
  expect(store.bills).toHaveLength(1);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete bill', exact: true }).click();
  await expect(
    page.getByRole('combobox', { name: 'Link an order (optional)', exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('combobox', { name: 'Link an order (optional)', exact: true })
      .locator('option', { hasText: 'Not billed' }),
  ).toHaveCount(1);
  expect(store.bills).toHaveLength(0);
  expect(store.orders).toHaveLength(1);
  expect(store.measurements).toHaveLength(1);
});
test('cancel, ten-item limit, failure retry ID and stale-bill protection', async ({ page }) => {
  const store = await seed(page);
  await page.getByRole('button', { name: 'Edit bill', exact: true }).click();
  let form = page.getByRole('form', { name: 'Edit saved bill' });
  await form.getByLabel('Amount 1 (₹)', { exact: true }).fill('999');
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(store.bills[0].total_amount).toBe(50000);
  await page.getByRole('button', { name: 'Edit bill', exact: true }).click();
  form = page.getByRole('form', { name: 'Edit saved bill' });
  for (let i = 0; i < 9; i++)
    await form.getByRole('button', { name: 'Add work item', exact: true }).click();
  await expect(form.getByRole('button', { name: 'Add work item', exact: true })).toBeDisabled();
  for (let i = 10; i > 1; i--)
    await form.getByRole('button', { name: `Remove work item ${i}`, exact: true }).click();
  await form.getByLabel('Amount 1 (₹)', { exact: true }).fill('-1');
  await form.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('valid amount');
  await form.getByLabel('Amount 1 (₹)', { exact: true }).fill('700');
  const changes: string[] = [];
  await page.route('**/rpc/update_notebook_bill', async (route) => {
    changes.push(route.request().postDataJSON().p_change);
    if (changes.length === 1) {
      const body = route.request().postDataJSON();
      Object.assign(store.bills[0], {
        revision: 2,
        last_change_id: body.p_change,
        bill_items: body.p_items,
        subtotal: 70000,
        total_amount: 70000,
        balance_amount: 60000,
      });
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Response lost. Retry.' }),
      });
    }
    return route.fallback();
  });
  await form.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('Response lost');
  await expect(form.getByLabel('Amount 1 (₹)', { exact: true })).toBeDisabled();
  await form.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(form).toHaveCount(0);
  expect(changes[1]).toBe(changes[0]);
  expect(store.bills[0].revision).toBe(2);
  await page.getByRole('button', { name: 'Edit bill', exact: true }).click();
  await form.getByLabel('Amount 1 (₹)', { exact: true }).fill('800');
  store.bills[0].revision = 3;
  await form.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('another device');
  expect(store.bills[0].total_amount).toBe(70000);
});
