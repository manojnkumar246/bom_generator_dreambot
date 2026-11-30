import { test, expect } from '@playwright/test';
import path from 'node:path';

const sample = name => path.resolve('..', 'sample-data', name);

test('import engine, inspect hierarchy, choose supplier, add item, export and reload', async ({ page }) => {
  const errors = [];
  const oilPart = `OIL-${Date.now()}`;
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/?tab=bom');
  await page.getByRole('tab', { name: 'Supplier Pricing' }).click();
  await page.locator('input[accept=".csv"]').setInputFiles(sample('engine-vendor-pricelist.csv'));
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Imported 80 prices from 11 vendors');
  await page.locator('.vendor-card').filter({ hasText: 'Ganga Foundry' }).click();
  await expect(page.locator('.vendor-parts')).toContainText('ENG-101');

  await page.getByRole('tab', { name: 'Design Machine BOM' }).click();
  const name = `Engine ${Date.now()}`;
  await page.getByLabel('Design name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Create design' }).click();
  await expect(page.locator('.upload-panel h2')).toContainText(name);
  await page.locator('input[accept=".step,.stp"]').setInputFiles(sample('engine-i4-1600.step'));
  await page.getByRole('button', { name: 'Upload & Analyze' }).click();
  await expect(page.getByRole('status')).toContainText('65 of 65 purchased lines');
  await expect(page.locator('.kpi').filter({ hasText: 'Material cost / unit' })).toContainText('1,80,884.00');
  await page.getByRole('button', { name: 'Expand all' }).click();
  await expect(page.locator('tr.bom-row')).toHaveCount(78);
  await page.getByPlaceholder('Search part number, name, vendor, material...').fill('ENG-101');
  await expect(page.locator('tr.bom-row')).toHaveCount(1);
  await page.locator('tr.bom-row').click();
  await expect(page.locator('.detail-panel')).toContainText('Cylinder Block Assembly');
  await page.locator('.detail-panel tr').filter({ hasText: 'Shakti Castings' }).getByRole('button', { name: 'Use', exact: true }).click();
  await expect(page.locator('.kpi').filter({ hasText: 'Material cost / unit' })).toContainText('1,82,184.00');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Excel' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain('_v1_BOM.xlsx');
  expect(await download.failure()).toBeNull();
  await page.getByPlaceholder('Search part number, name, vendor, material...').fill('');
  await page.getByRole('button', { name: 'Collapse', exact: true }).click();
  await expect(page.locator('tr.bom-row')).toHaveCount(1);

  await page.getByText('Add a missing BOM item manually', { exact: false }).click();
  await page.getByLabel('Part / assembly name').fill('Engine oil');
  await page.getByLabel('Part number', { exact: true }).fill(oilPart);
  await page.getByLabel('Quantity per parent').fill('4');
  await page.getByRole('button', { name: 'Add BOM item' }).click();
  await expect(page.getByRole('status')).toContainText('BOM item added');
  await expect(page.locator('.kpi').filter({ hasText: 'Missing prices' })).toContainText('1');
  await page.getByPlaceholder('Search part number, name, vendor, material...').fill(oilPart);
  await page.locator('tr.bom-row').filter({ hasText: 'Engine oil' }).click();
  await page.locator('.quote-form select').selectOption({ label: 'Ganga Foundry Works' });
  await page.getByPlaceholder('Unit price INR').fill('150');
  await page.getByPlaceholder('Lead days').fill('3');
  await page.getByPlaceholder('MOQ', { exact: true }).fill('1');
  await page.locator('.quote-form').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.alert.success[role="status"]')).toContainText('Quote saved');
  await expect(page.locator('.kpi').filter({ hasText: 'Missing prices' })).toContainText('0');
  await page.reload();
  await page.locator('.design-item').filter({ hasText: name }).click();
  await expect(page.locator('.kpi').filter({ hasText: 'BOM lines' })).toContainText('79');
  await expect(page.locator('.kpi').filter({ hasText: 'Material cost / unit' })).toContainText('1,82,784.00');
  await page.getByPlaceholder('Search part number, name, vendor, material...').fill('ENG-101');
  await page.locator('tr.bom-row').click();
  await expect(page.locator('.detail-panel')).toContainText('Cylinder Block Assembly');
  await page.locator('input[accept=".step,.stp"]').setInputFiles(sample('engine-i4-1600.step'));
  await page.getByRole('button', { name: 'Upload & Analyze' }).click();
  await expect(page.getByRole('status')).toContainText('78 BOM nodes');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.kpi').filter({ hasText: 'BOM lines' })).toContainText('79');
  await expect(page.locator('.kpi').filter({ hasText: 'Material cost / unit' })).toContainText('1,81,484.00');
  expect(errors).toEqual([]);
});

test('invalid STEP revision displays an error without losing the previous BOM', async ({ page }) => {
  await page.goto('/?tab=bom');
  await page.getByLabel('Design name', { exact: true }).fill(`Revision ${Date.now()}`);
  await page.getByRole('button', { name: 'Create design' }).click();
  await expect(page.locator('.upload-panel')).toBeVisible();
  await page.locator('input[accept=".step,.stp"]').setInputFiles(sample('engine-i4-1600.step'));
  await page.getByRole('button', { name: 'Upload & Analyze' }).click();
  await expect(page.getByRole('status')).toContainText('78 BOM nodes');
  await page.locator('input[accept=".step,.stp"]').setInputFiles({
    name: 'broken.step', mimeType: 'application/step', buffer: Buffer.from('not a STEP file'),
  });
  await page.getByRole('button', { name: 'Upload & Analyze' }).click();
  await expect(page.getByRole('alert')).toContainText('Not a STEP');
  await expect(page.locator('.kpi').filter({ hasText: 'BOM lines' })).toContainText('78');
});
