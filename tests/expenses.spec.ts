import { test, expect } from '@playwright/test';
import { setup, customerId } from './notebook-fixture';
const nav = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('navigation').getByRole('button', { name, exact: true });

test('expenses have three simple fields, monthly totals include every page, and dashboard updates after saving', async ({
  page,
}) => {
  const store = await setup(page);
  const today = new Date().toLocaleDateString('en-CA');
  const old = today.slice(0, 4) + '-01-01' === today ? '2025-12-01' : '2024-01-01';
  store.bills.push(
    { id: 'b1', customer_id: customerId, bill_date: today, total_amount: 250000 },
    { id: 'b2', customer_id: customerId, bill_date: old, total_amount: 900000 },
  );
  for (let i = 0; i < 30; i++)
    store.expenses.push({
      id: `e${i}`,
      expense_date: today,
      amount: 1000,
      note: 'Thread',
      created_at: new Date().toISOString(),
    });
  store.expenses.push({ id: 'old', expense_date: old, amount: 50000, note: 'Old rent' });
  await page.goto('/');
  const cards = page.getByRole('region', { name: 'This month’s money' });
  await expect(cards).toContainText('₹2,500.00');
  await expect(cards).toContainText('₹300.00');
  await expect(cards).toContainText('₹2,200.00');
  await nav(page, 'Expenses').click();
  await expect(page.getByLabel('Expense date', { exact: true })).toHaveValue(today);
  await expect(page.locator('fieldset input:visible, fieldset textarea:visible')).toHaveCount(3);
  await expect(
    page.getByRole('heading', { name: 'Month-wise expenses', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: '₹300.00', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '₹500.00', exact: true })).toBeVisible();
  await page.getByLabel('Expense amount (₹)', { exact: true }).fill('100.50');
  await page.getByLabel('Note (optional)', { exact: true }).fill('Needles');
  await page.getByRole('button', { name: 'Save expense', exact: true }).click();
  await expect(page.getByText('Expense saved.', { exact: true })).toBeVisible();
  expect(store.expenses).toHaveLength(32);
  expect(store.expenses.at(-1)?.amount).toBe(10050);
  await expect(page.getByRole('cell', { name: '₹400.50', exact: true })).toBeVisible();
  await nav(page, 'Dashboard').click();
  await expect(cards).toContainText('₹400.50');
  await expect(cards).toContainText('₹2,099.50');
});

test('expense draft survives changing sections and reset confirmation respects Cancel', async ({
  page,
}) => {
  await setup(page);
  await page.goto('/#Expenses');
  await page.getByLabel('Expense amount (₹)', { exact: true }).fill('42');
  await nav(page, 'Dashboard').click();
  await nav(page, 'Expenses').click();
  await expect(page.getByLabel('Expense amount (₹)', { exact: true })).toHaveValue('42');
  page.once('dialog', (d) => d.dismiss());
  await nav(page, 'Expenses').click();
  await expect(page.getByLabel('Expense amount (₹)', { exact: true })).toHaveValue('42');
  page.once('dialog', (d) => d.accept());
  await nav(page, 'Expenses').click();
  await expect(page.getByLabel('Expense amount (₹)', { exact: true })).toHaveValue('');
});

test('lost save response keeps the expense for retry with the same ID; zero expense is rejected', async ({
  page,
}) => {
  const store = await setup(page);
  let first = true;
  let id = '';
  await page.route('**/rest/v1/rpc/save_notebook_expense', async (route) => {
    const body = route.request().postDataJSON();
    if (first) {
      first = false;
      id = body.p_id;
      store.expenses.push({
        id,
        expense_date: body.p_date,
        amount: body.p_amount,
        note: body.p_note,
      });
      await route.abort();
    } else {
      expect(body.p_id).toBe(id);
      await route.fallback();
    }
  });
  await page.goto('/#Expenses');
  await page.getByLabel('Expense amount (₹)', { exact: true }).fill('0');
  await page.getByRole('button', { name: 'Save expense', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('greater than zero');
  expect(store.expenses).toHaveLength(0);
  await page.getByLabel('Expense amount (₹)', { exact: true }).fill('50');
  await page.getByRole('button', { name: 'Save expense', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByLabel('Expense amount (₹)', { exact: true })).toHaveValue('50');
  await page.getByRole('button', { name: 'Save expense', exact: true }).click();
  await expect(page.getByText('Expense saved.', { exact: true })).toBeVisible();
  expect(store.expenses).toHaveLength(1);
});

test('saving a bill refreshes the cached monthly income cards', async ({ page }) => {
  await setup(page);
  await page.goto('/');
  const cards = page.getByRole('region', { name: 'This month’s money' });
  await expect(cards).toContainText('₹0.00');
  await nav(page, 'Create Bill').click();
  await page.getByRole('button', { name: /Priya Sharma.*9876543210/ }).click();
  await page.getByLabel('Amount 1 (₹)', { exact: true }).fill('500');
  await page.getByLabel('Discount (₹, optional)', { exact: true }).fill('50');
  await page.getByRole('button', { name: 'Save bill & prepare PDF', exact: true }).click();
  await expect(page.getByText('Bill saved to your shop records.', { exact: true })).toBeVisible();
  await nav(page, 'Dashboard').click();
  await expect(cards).toContainText('₹450.00');
});

test('Edit amount supports cancel and validation, preserves date/note, and refreshes monthly totals and profit', async ({
  page,
}) => {
  const store = await setup(page);
  const today = new Date().toLocaleDateString('en-CA');
  store.expenses.push(
    {
      id: 'edit-me',
      expense_date: today,
      amount: 50000,
      note: 'Tailor advance',
      created_at: new Date().toISOString(),
    },
    {
      id: 'keep-me',
      expense_date: today,
      amount: 10000,
      note: 'Thread',
      created_at: new Date().toISOString(),
    },
  );
  await page.goto('/');
  const cards = page.getByRole('region', { name: 'This month’s money' });
  await expect(cards).toContainText('₹600.00');
  await nav(page, 'Expenses').click();
  const row = page.getByRole('row').filter({ hasText: 'Tailor advance' });
  await row.getByRole('button', { name: 'Edit amount', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Edit expense amount', exact: true });
  await expect(modal.getByLabel('New expense amount (₹)', { exact: true })).toHaveValue('500.00');
  await modal.getByLabel('New expense amount (₹)', { exact: true }).fill('700');
  await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(modal).toHaveCount(0);
  expect(store.expenses[0].amount).toBe(50000);
  await row.getByRole('button', { name: 'Edit amount', exact: true }).click();
  await modal.getByLabel('New expense amount (₹)', { exact: true }).fill('0');
  await modal.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(modal.getByRole('alert')).toContainText('greater than zero');
  expect(store.expenses[0].amount).toBe(50000);
  await modal.getByLabel('New expense amount (₹)', { exact: true }).fill('700');
  await modal.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText('Expense amount updated.', { exact: true })).toBeVisible();
  await expect(row).toContainText('₹700.00');
  expect(store.expenses).toHaveLength(2);
  expect(store.expenses[0]).toMatchObject({
    id: 'edit-me',
    expense_date: today,
    amount: 70000,
    note: 'Tailor advance',
  });
  expect(store.expenses[1].amount).toBe(10000);
  await expect(page.getByRole('cell', { name: '₹800.00', exact: true })).toBeVisible();
  await nav(page, 'Dashboard').click();
  await expect(cards).toContainText('₹800.00');
  await expect(cards).toContainText('₹-800.00');
});

test('failed amount edit keeps input for retry and stale edits do not overwrite another device', async ({
  page,
}) => {
  const store = await setup(page);
  store.expenses.push({
    id: 'edit-me',
    expense_date: new Date().toLocaleDateString('en-CA'),
    amount: 50000,
    note: 'Tailor advance',
  });
  let first = true;
  await page.route('**/rest/v1/rpc/update_notebook_expense_amount', async (route) => {
    if (first) {
      first = false;
      await route.abort();
    } else await route.fallback();
  });
  await page.goto('/#Expenses');
  await page.getByRole('button', { name: 'Edit amount', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Edit expense amount', exact: true });
  await modal.getByLabel('New expense amount (₹)', { exact: true }).fill('650');
  await modal.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(modal.getByRole('alert')).toBeVisible();
  await expect(modal.getByLabel('New expense amount (₹)', { exact: true })).toHaveValue('650');
  expect(store.expenses[0].amount).toBe(50000);
  store.expenses[0].amount = 60000;
  await modal.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(modal.getByRole('alert')).toContainText('another device');
  expect(store.expenses[0].amount).toBe(60000);
  await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Tailor advance' })).toContainText(
    '₹600.00',
  );
  await page.getByRole('button', { name: 'Edit amount', exact: true }).click();
  await expect(modal.getByLabel('New expense amount (₹)', { exact: true })).toHaveValue('600.00');
  await modal.getByLabel('New expense amount (₹)', { exact: true }).fill('650');
  await modal.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(modal).toHaveCount(0);
  expect(store.expenses[0].amount).toBe(65000);
});

test('delete expense confirms, cancels, retries and refreshes monthly totals and profit', async ({
  page,
}) => {
  const store = await setup(page);
  const today = new Date().toLocaleDateString('en-CA');
  store.expenses.push(
    { id: 'delete-me', expense_date: today, amount: 50000, note: 'Test thread' },
    { id: 'keep-me', expense_date: today, amount: 10000, note: 'Keep rent' },
  );
  await page.goto('/');
  const cards = page.getByRole('region', { name: 'This month’s money' });
  await expect(cards).toContainText('₹600.00');
  await nav(page, 'Expenses').click();
  const row = page.getByRole('row').filter({ hasText: 'Test thread' });
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Delete expense?', exact: true });
  await expect(modal).toContainText('₹500.00');
  await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(store.expenses).toHaveLength(2);
  let first = true;
  await page.route('**/rest/v1/rpc/delete_notebook_expense', async (route) => {
    if (first) {
      first = false;
      await route.abort();
    } else await route.fallback();
  });
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  await modal.getByRole('button', { name: 'Delete expense', exact: true }).click();
  await expect(modal.getByRole('alert')).toBeVisible();
  expect(store.expenses).toHaveLength(2);
  await modal.getByRole('button', { name: 'Delete expense', exact: true }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText('Expense deleted.', { exact: true })).toBeVisible();
  await expect(row).toHaveCount(0);
  expect(store.expenses.map((e) => e.id)).toEqual(['keep-me']);
  await nav(page, 'Dashboard').click();
  await expect(cards).toContainText('₹100.00');
  await expect(cards).toContainText('₹-100.00');
});

test('stale expense deletion requires reopening before confirming the latest amount', async ({
  page,
}) => {
  const store = await setup(page);
  store.expenses.push({
    id: 'stale-delete',
    expense_date: new Date().toLocaleDateString('en-CA'),
    amount: 10000,
    note: 'Thread',
  });
  await page.goto('/#Expenses');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Delete expense?' });
  store.expenses[0].amount = 20000;
  await modal.getByRole('button', { name: 'Delete expense', exact: true }).click();
  await expect(modal.getByRole('alert')).toContainText('another device');
  expect(store.expenses).toHaveLength(1);
  await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Thread' })).toContainText('₹200.00');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(modal).toContainText('₹200.00');
  await modal.getByRole('button', { name: 'Delete expense', exact: true }).click();
  await expect(modal).toHaveCount(0);
  expect(store.expenses).toHaveLength(0);
});
