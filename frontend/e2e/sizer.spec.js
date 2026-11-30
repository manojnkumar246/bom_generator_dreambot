import { test, expect } from '@playwright/test';

test('SAM sizer calculates, validates, rotates the 3D envelope and exports URDF', async ({ page }) => {
  await page.goto('/?tab=sizer');
  await expect(page.getByRole('heading', { name: 'SAM Robot Sizer' })).toBeVisible();
  await expect(page.getByText('Estimated mass')).toBeVisible();
  const dimensions = page.locator('.sizer-metrics');
  await expect(dimensions).toContainText('759 mm');

  await page.getByLabel('Payload (kg)').fill('10');
  await page.getByLabel('Runtime (hours)').fill('2');
  await page.getByRole('button', { name: 'Calculate size' }).click();
  await expect(dimensions).toContainText('500 mm');
  await expect(dimensions).toContainText('400 mm');
  await expect(dimensions).toContainText('300 mm');

  await page.getByLabel('Payload (kg)').fill('0');
  await page.getByRole('button', { name: 'Calculate size' }).click();
  await expect(page.getByRole('alert')).toContainText('Payload must be greater than 0');
  await expect(dimensions).toContainText('500 mm');

  await page.getByLabel('Or describe it in words').fill('Industrial robot carrying 50kg for 6 hours');
  await page.getByRole('button', { name: 'Read prompt and calculate' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Prompt understood: 50 kg for 6 h.' })).toBeVisible();
  await expect(page.getByLabel('Payload (kg)')).toHaveValue('50');
  await page.getByLabel('Or describe it in words').fill('make a robot');
  await page.getByRole('button', { name: 'Read prompt and calculate' }).click();
  await expect(page.getByRole('alert')).toContainText('Provide payload and runtime');

  const canvas = page.getByLabel(/Rotatable 3D bounding envelope/);
  const before = await canvas.evaluate(c => c.toDataURL());
  await canvas.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  expect(await canvas.evaluate(c => c.toDataURL())).not.toBe(before);
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 130);
  await page.mouse.up();
  await page.getByRole('button', { name: 'Reset view' }).click();
  expect(await canvas.evaluate(c => c.toDataURL())).not.toBe('');

  await page.getByLabel('Scale height with payload').check();
  await expect(page.locator('.sizer-code')).toContainText('<link name="base_link">');
  await page.getByRole('tab', { name: 'JSON' }).click();
  await expect(page.locator('.sizer-code')).toContainText('inertia_tensor');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download URDF' }).click();
  expect((await download).suggestedFilename()).toBe('sam_50kg_6h.urdf');
});
