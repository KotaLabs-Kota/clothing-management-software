import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';

test.describe('local-only phone edition', () => {
  test.skip(
    process.env.LOCAL_PHONE_TEST !== '1',
    'Run against npm run build:mobile with LOCAL_PHONE_TEST=1',
  );
  test.use({ viewport: { width: 393, height: 873 }, hasTouch: true });
  test('empty shop, reachable navigation, real customer persistence and simple backup restore', async ({
    page,
    browser,
    baseURL,
  }) => {
    const remote: string[] = [];
    page.on('request', (request) => {
      if (/googleapis|firebaseio|identitytoolkit|firestore/.test(request.url()))
        remote.push(request.url());
    });
    await page.goto('/');
    await expect(page.getByText('ON THIS PHONE', { exact: true })).toBeVisible();
    await expect(page.getByText('DEMO WORKSPACE', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Phone navigation' })).toBeVisible();
    await page.getByRole('button', { name: 'Go to Customers', exact: true }).tap();
    await expect(page.getByRole('cell')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add customer', exact: true }).first().tap();
    await page.getByLabel('Full name *').fill('Vivo shop customer');
    await page.getByLabel('Mobile number *').fill('9876543208');
    await page.getByRole('dialog').getByRole('button', { name: 'Add customer', exact: true }).tap();
    await expect(
      page.getByRole('heading', { name: 'Vivo shop customer', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Close dialog' }).last().tap();
    await page.reload();
    await expect(page.getByText('Vivo shop customer', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'More shop tools', exact: true }).tap();
    await page.getByRole('button', { name: 'Settings', exact: true }).tap();
    await expect(page.getByText('Saved on this phone', { exact: true }).last()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sync now', exact: true })).toHaveCount(0);
    expect(await page.locator('main').innerText()).not.toMatch(
      /\bJSON\b|Firebase|environment variables/i,
    );
    const event = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save backup', exact: true }).tap();
    const download = await event;
    expect(download.suggestedFilename()).toMatch(/KotaLabs-backup-.*\.zip$/);
    const bytes = await readFile((await download.path())!);
    const zip = await JSZip.loadAsync(bytes);
    const payload = JSON.parse(await zip.file('records.data')!.async('string'));
    expect(payload.demo).toBe(false);
    expect(payload.data.customers[0].name).toBe('Vivo shop customer');
    const other = await browser.newContext({
      baseURL,
      viewport: { width: 393, height: 873 },
      hasTouch: true,
    });
    const replacement = await other.newPage();
    await replacement.goto('/#Settings');
    await replacement
      .getByLabel('Choose shop backup file')
      .setInputFiles({
        name: download.suggestedFilename(),
        mimeType: 'application/zip',
        buffer: bytes,
      });
    await expect(replacement.getByRole('dialog', { name: 'Review your restore' })).toBeVisible();
    await replacement.getByRole('button', { name: 'Restore new records', exact: true }).tap();
    await replacement.getByRole('button', { name: 'Go to Customers', exact: true }).tap();
    await expect(replacement.getByText('Vivo shop customer', { exact: true })).toBeVisible();
    await other.close();
    await page.getByRole('button', { name: 'Go to Design Studio', exact: true }).tap();
    await page.getByRole('button', { name: 'Elements', exact: true }).tap();
    await page.getByRole('button', { name: 'Add patch pocket', exact: true }).tap();
    await page.getByRole('button', { name: 'Save / Open', exact: true }).tap();
    await expect(page.getByRole('button', { name: 'Save design', exact: false })).toBeVisible();
    await expect(
      page
        .locator('.at-export-menu')
        .getByRole('button', { name: 'Open saved design', exact: false }),
    ).toBeVisible();
    expect(await page.locator('main').innerText()).not.toMatch(/\bJSON\b/i);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(remote).toEqual([]);
  });
});
