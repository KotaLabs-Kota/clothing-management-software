import { test, expect } from '@playwright/test';
import { setup, customerId } from './notebook-fixture';
const person = /Priya Sharma.*9876543210/;
test('tapping Create Bill again opens its start screen after saving, without changing the bill', async ({
  page,
}) => {
  const store = await setup(page);
  await page.goto('/#Create%20Bill');
  await page.getByRole('button', { name: person }).click();
  await page.getByLabel('Amount 1 (₹)', { exact: true }).fill('500');
  await page.getByRole('button', { name: 'Save bill & prepare PDF', exact: true }).click();
  await expect(page.getByText('Bill saved to your shop records.', { exact: true })).toBeVisible();
  let dialogs = 0;
  page.on('dialog', async (d) => {
    dialogs++;
    await d.dismiss();
  });
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Create Bill', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Select customer', exact: true })).toBeVisible();
  await expect(page.getByText('Bill saved to your shop records.', { exact: true })).toHaveCount(0);
  expect(dialogs).toBe(0);
  expect(store.bills).toHaveLength(1);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
test('same-section billing reset asks before clearing work and respects Cancel', async ({
  page,
}) => {
  await setup(page);
  await page.goto('/#Create%20Bill');
  await page.getByRole('button', { name: person }).click();
  await page.getByLabel('Amount 1 (₹)', { exact: true }).fill('650');
  const nav = page
    .getByRole('navigation')
    .getByRole('button', { name: 'Create Bill', exact: true });
  page.once('dialog', (d) => d.dismiss());
  await nav.click();
  await expect(page.getByLabel('Amount 1 (₹)', { exact: true })).toHaveValue('650');
  page.once('dialog', (d) => d.accept());
  await nav.click();
  await expect(page.getByRole('heading', { name: 'Select customer', exact: true })).toBeVisible();
  await expect(page.getByLabel('Amount 1 (₹)', { exact: true })).toHaveCount(0);
});
test('same-section New Order reset respects Cancel and returns to customer selection on confirmation', async ({
  page,
}) => {
  await setup(page);
  await page.goto('/#New%20Order');
  await page.getByRole('button', { name: person }).click();
  await expect(
    page.getByRole('heading', { name: 'Priya Sharma · Measurement photograph', exact: true }),
  ).toBeVisible();
  const nav = page.getByRole('navigation').getByRole('button', { name: 'New Order', exact: true });
  page.once('dialog', (d) => d.dismiss());
  await nav.click();
  await expect(
    page.getByRole('heading', { name: 'Priya Sharma · Measurement photograph', exact: true }),
  ).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await nav.click();
  await expect(page.getByRole('heading', { name: 'Select customer', exact: true })).toBeVisible();
});
test('Customers returns to its list and resets search; Dashboard and Reports reset their local views', async ({
  page,
}) => {
  await setup(page);
  await page.goto('/#Customers/' + customerId);
  const nav = page.getByRole('navigation');
  await expect(page.getByRole('heading', { name: 'Priya Sharma', exact: true })).toBeVisible();
  await nav.getByRole('button', { name: 'Customers', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Customers', exact: true })).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Search customers by name, mobile or customer ID', exact: true })
    .fill('Other');
  await nav.getByRole('button', { name: 'Customers', exact: true }).click();
  await expect(
    page.getByRole('textbox', {
      name: 'Search customers by name, mobile or customer ID',
      exact: true,
    }),
  ).toHaveValue('');
  await nav.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Search customers by name, mobile or customer ID', exact: true })
    .fill('Other');
  await nav.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await expect(
    page.getByRole('textbox', {
      name: 'Search customers by name, mobile or customer ID',
      exact: true,
    }),
  ).toHaveValue('');
  await nav.getByRole('button', { name: 'Reports', exact: true }).click();
  const original = await page.getByLabel('Start date', { exact: true }).inputValue();
  await page.getByLabel('Start date', { exact: true }).fill('2020-01-01');
  await page.getByRole('button', { name: 'Show records', exact: true }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await nav.getByRole('button', { name: 'Reports', exact: true }).click();
  await expect(page.getByLabel('Start date', { exact: true })).toHaveValue(original);
  await expect(page.getByRole('table')).toHaveCount(0);
});
