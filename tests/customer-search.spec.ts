import { test, expect } from '@playwright/test';
import { setup, customerId } from './notebook-fixture';

for (const section of ['Customers', 'New Order', 'Create Bill']) {
  test(`${section}: search by customer ID, partial ID, name and mobile`, async ({ page }) => {
    const store = await setup(page);
    const original = { ...store.customers[0] };
    // Put the target beyond the first page: search must run on the server, not the visible rows.
    store.customers.unshift(
      ...Array.from({ length: 27 }, (_, i) => ({
        ...original,
        id: `other-${i}`,
        customer_code: `KL-${String(i + 100).padStart(8, '0')}`,
        name: `Other customer ${i}`,
        phone: `900000${String(i).padStart(4, '0')}`,
      })),
    );
    await page.goto('/#' + encodeURIComponent(section));
    const search = page.getByRole('textbox', {
      name: 'Search customers by name, mobile or customer ID',
      exact: true,
    });
    const target = page.getByRole('button', { name: /Priya Sharma.*9876543210.*KL-00000001/ });
    await expect(search).toBeVisible();
    await expect(page.getByRole('button', { name: /Other customer 0 / })).toBeVisible();
    await expect(target).toHaveCount(0);
    for (const term of ['KL-00000001', '  kl-00000001  ', '00000001', 'Priya', '9876543210']) {
      const response = page.waitForResponse((r) => {
        const url = new URL(r.url());
        return (
          url.pathname === '/rest/v1/customers' &&
          !!url.searchParams.get('or') &&
          r.request().method() === 'GET'
        );
      });
      await search.fill(term);
      const result = await response;
      expect(new URL(result.url()).searchParams.get('or')).toContain('customer_code.ilike.');
      await expect(target).toBeVisible();
      await expect(page.getByRole('button', { name: /Other customer 0 / })).toHaveCount(0);
    }
    await search.fill('KL-99999999');
    await expect(
      page.getByText('No customers found. Add a customer to start.', { exact: true }),
    ).toBeVisible();
    await expect(target).toHaveCount(0);
    await search.fill('KL-00000001');
    await expect(target).toBeVisible();
    await target.click();
    if (section === 'Customers') {
      await expect(page).toHaveURL(new RegExp(customerId));
      await expect(page.getByRole('heading', { name: 'Priya Sharma', exact: true })).toBeVisible();
    } else {
      await expect(
        page.getByRole('heading', {
          name:
            section === 'New Order'
              ? 'Priya Sharma · Measurement photograph'
              : 'Bill for Priya Sharma',
          exact: true,
        }),
      ).toBeVisible();
    }
  });
}
