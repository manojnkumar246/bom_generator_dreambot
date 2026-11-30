import { test, expect } from '@playwright/test';

async function directoryVendor(request, suffix = Date.now()) {
  const vendor = { vendor_id: `E2E-${suffix}`, company_name: `Controls vendor ${suffix}`, email: 'supplier@example.test', whatsapp_number: '+919876543210' };
  const response = await request.post('/vendors', { data: vendor });
  expect(response.ok(), await response.text()).toBe(true);
  return vendor;
}

test('scaler paging, keyboard editing, persistent assignments, filters and multi-page selection', async ({ page, request }) => {
  const vendor = await directoryVendor(request);
  await page.goto('/');
  await expect(page.locator('.part-table tbody tr')).toHaveCount(10);
  const firstPage = await page.locator('.part-table tbody tr').allTextContents();
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page.getByText('Page 2 of', { exact: false })).toBeVisible();
  expect(await page.locator('.part-table tbody tr').allTextContents()).not.toEqual(firstPage);
  await page.getByRole('button', { name: 'Previous page', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Previous page', exact: true })).toBeDisabled();
  await page.getByLabel('Select this page', { exact: true }).check();
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await page.locator('.part-table tbody input[type=checkbox]').first().check();
  await expect(page.getByRole('button', { name: 'Send RFQ (11 Selected)', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Deselect All', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Send RFQ (11 Selected)', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Add Part', exact: true }).click();
  const name = `Persisted assignment ${Date.now()}`;
  await page.getByLabel('Part Name', { exact: true }).fill(name);
  await page.getByRole('dialog', { name: 'Add New Part' }).getByRole('button', { name: 'Add Part', exact: true }).click();
  await expect(page.locator('.part-table')).toContainText(name);
  await page.getByPlaceholder('Search part name, part number or description...').fill(name);
  await page.locator('.part-table tbody tr').focus();
  await page.keyboard.press('Enter');
  for (const [index, category] of ['Customizable DreamBot Part', 'Off-the-Shelf Part', 'Fixed DreamBot Part'].entries()) {
    if (index) await page.locator('.part-table tbody tr').click();
    await page.getByLabel('Scalability Type', { exact: true }).selectOption(category);
    await page.getByLabel('Assigned Vendor', { exact: true }).selectOption(vendor.vendor_id);
    await page.getByRole('button', { name: 'Save Changes', exact: true }).click();
    await page.getByLabel('Filter scalability', { exact: true }).selectOption(category);
    await expect(page.locator('.part-table tbody tr')).toContainText(category);
    await page.getByLabel('Filter scalability', { exact: true }).selectOption('All');
  }
  await page.reload();
  await page.getByPlaceholder('Search part name, part number or description...').fill(name);
  await expect(page.locator('.part-table tbody tr')).toContainText('Fixed DreamBot Part');
  await page.locator('.part-table tbody tr').click();
  await expect(page.getByLabel('Assigned Vendor', { exact: true })).toHaveValue(vendor.vendor_id);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByLabel('Filter scalability', { exact: true }).selectOption('Customizable DreamBot Part');
  await expect(page.locator('.part-table tbody tr')).toHaveCount(0);
  await expect(page.locator('.pagination')).toContainText('Showing 0–0 of 0');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(page.locator('.part-table tbody tr')).toHaveCount(10);
});

test('vendor CSV opens chooser, imports atomically and persists capabilities without fake contacts', async ({ page }) => {
  await page.goto('/?tab=vendors');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import CSV', exact: true }).click();
  const name = `CSV supplier ${Date.now()}`;
  await (await chooser).setFiles({
    name: 'directory.csv', mimeType: 'text/csv',
    buffer: Buffer.from(`company_name,email,whatsapp_number,services\n${name},supplier@example.test,+919876543210,CNC Machining;Assembly\n`)
  });
  await expect(page.getByRole('status')).toContainText('1');
  const card = page.locator('.vendor-card').filter({ hasText: name });
  await expect(card).toContainText('supplier@example.test');
  await expect(card).toContainText('CNC Machining');
  await page.reload();
  await expect(page.locator('.vendor-card').filter({ hasText: name })).toContainText('Assembly');
  await page.getByLabel('Vendor directory CSV', { exact: true }).setInputFiles({
    name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('company_name,email\nMust not import,wrong-email\n')
  });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.vendor-card').filter({ hasText: 'Must not import' })).toHaveCount(0);
});

test('header controls, unknown URLs, keyboard navigation and visible network recovery', async ({ page }) => {
  await page.goto('/?tab=not-a-page');
  await expect(page.getByRole('heading', { name: 'Part Scalability Matrix' })).toBeVisible();
  await page.getByRole('button', { name: 'System status', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'System status', exact: true })).toContainText('Database: connected');
  await page.getByRole('button', { name: 'Recheck connection', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'System status', exact: true })).toContainText('Database: connected');
  await page.getByRole('button', { name: 'Close workspace panel', exact: true }).click();
  await page.getByRole('button', { name: 'Workspace information', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Workspace information', exact: true })).toContainText('No user is signed in');
  await expect(page.getByRole('link', { name: 'API documentation', exact: true })).toHaveAttribute('href', '/docs');
  await page.getByRole('button', { name: 'Close workspace panel', exact: true }).click();
  await page.locator('.sidebar li').filter({ hasText: 'Products & Data' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Product Management' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Part Scalability Matrix' })).toBeVisible();
  await page.route('**/vendors', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ detail: 'Directory offline for test' }) }));
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Directory offline for test');
  await page.unroute('**/vendors');
  await page.getByRole('button', { name: 'Retry vendor directory', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('vendor modal registers real details and remains usable at a small laptop viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.goto('/?tab=vendors');
  await page.getByRole('button', { name: 'Add New Vendor', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Register vendor', exact: true });
  const name = `Modal company ${Date.now()}`;
  await dialog.getByLabel('Company Name', { exact: true }).fill(name);
  await dialog.getByLabel('CIN', { exact: true }).fill('CIN-TEST');
  await dialog.getByLabel('GST Number', { exact: true }).fill('GST-TEST');
  await dialog.getByLabel('Registered Address', { exact: true }).fill('Test address');
  await dialog.getByLabel('Email Address', { exact: true }).fill('modal@example.test');
  await dialog.getByLabel('WhatsApp Number', { exact: true }).fill('+919876543210');
  const capability = dialog.locator('.service-card').first();
  const capabilityName = await capability.locator('.service-name').textContent();
  await capability.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Register Vendor', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const card = page.locator('.vendor-card').filter({ hasText: name });
  await expect(card).toContainText(capabilityName);
  await expect(card).toContainText('Test address');
  await card.getByRole('button', { name: 'Prepare RFQ Package', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Prepare RFQ', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close RFQ', exact: true }).click();
  await page.getByRole('button', { name: 'Add New Vendor', exact: true }).click();
  await page.getByRole('dialog', { name: 'Register vendor', exact: true }).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
