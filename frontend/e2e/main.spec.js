import { test, expect } from '@playwright/test';

test('original scaler actions and persisted vendor registration remain available', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Part Scalability Matrix' })).toBeVisible();
  await page.getByRole('button', { name: 'Add Part', exact: true }).click();
  const partName = `Browser test bracket ${Date.now()}`;
  await page.getByPlaceholder('e.g. Main Frame Assembly').fill(partName);
  await page.locator('.modal-content').getByRole('button', { name: 'Add Part', exact: true }).click();
  await expect(page.locator('.part-table')).toContainText(partName);
  await page.reload();
  await page.getByPlaceholder('Search part name, part number or description...').fill(partName);
  await expect(page.locator('.part-table')).toContainText(partName);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  expect((await download).suggestedFilename()).toContain('SAM_Builder_BOM');

  await page.locator('.sidebar li').filter({ hasText: 'Register Vendor' }).click();
  const name = `Browser supplier ${Date.now()}`;
  await page.getByPlaceholder('e.g. ABC Engineering Pvt Ltd').fill(name);
  await page.getByRole('button', { name: 'Register Vendor', exact: true }).click();
  await expect(page.locator('.success-banner')).toContainText('successfully registered');
  await page.reload();
  await page.locator('.sidebar li').filter({ hasText: 'BOM Generator' }).click();
  await page.getByRole('tab', { name: 'Supplier Pricing' }).click();
  await page.getByPlaceholder('Search vendors...').fill(name);
  await expect(page.locator('.vendor-card')).toHaveCount(1);
  await expect(page.locator('.vendor-card')).toContainText(name);
  await page.locator('.sidebar li').filter({ hasText: 'Products & Data' }).click();
  await expect(page.getByRole('heading', { name: 'Product Management' })).toBeVisible();
  const productName = `Browser product ${Date.now()}`;
  await page.getByPlaceholder('e.g. SAM Robot Arm v2').fill(productName);
  await page.locator('input[accept=".csv,.xlsx"]').setInputFiles({
    name: 'parts.csv', mimeType: 'text/csv', buffer: Buffer.from('part_number,quantity\nP1,2\n'),
  });
  await page.getByRole('button', { name: 'Save Product & Upload Data' }).click();
  await expect(page.locator('.success-banner')).toContainText('successfully uploaded');
  await page.locator('.sidebar li').filter({ hasText: 'Vendors' }).click();
  await page.locator('.vendor-card').filter({ hasText: name }).getByRole('button', { name: 'Prepare RFQ Package' }).click();
  const productChoice = page.getByLabel('Product attachments', { exact: true });
  await expect(productChoice).toContainText(productName);
  const productValue = await productChoice.locator('option').filter({ hasText: productName }).getAttribute('value');
  await productChoice.selectOption(productValue);
  await page.getByRole('button', { name: 'Prepare RFQ Package', exact: true }).last().click();
  await expect(page.getByText('RFQ Package Prepared', { exact: true })).toBeVisible();
  const zip = page.waitForEvent('download');
  await page.getByRole('link', { name: /Download ZIP Package/ }).click();
  expect((await zip).suggestedFilename()).toMatch(/\.zip$/);
});
