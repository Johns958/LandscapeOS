import { expect, test } from '@playwright/test';
import {
  cleanupEstimateWorkspaceItem,
  seedEstimateWorkspaceItem,
  type SeededWorkspaceItem,
} from './helpers/supabase-estimate-workspace-seeding';

let seededItem: SeededWorkspaceItem | null = null;

test.beforeAll(async () => {
  seededItem = await seedEstimateWorkspaceItem();
  console.log(`[e2e seeding] workspace item id=${seededItem.id} code=${seededItem.itemCode}`);
});

test.afterAll(async () => {
  if (!seededItem) return;
  await cleanupEstimateWorkspaceItem(seededItem);
  console.log(`[e2e cleanup] workspace item id=${seededItem.id}`);
  seededItem = null;
});

test('estimate workspace 2.0 layout and interactions', async ({ page }) => {
  test.setTimeout(120_000);

  if (!seededItem) {
    throw new Error('Workspace seed did not initialize.');
  }

  await page.goto(`/estimates/${seededItem.estimateId}/edit`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await expect(page.getByTestId('estimate-workspace-layout')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('workspace-left-nav')).toBeVisible();
  await expect(page.getByTestId('workspace-line-grid')).toBeVisible();
  await expect(page.getByTestId('workspace-live-summary')).toBeVisible();

  const baselineSelling = await page.getByTestId('summary-selling-price').innerText();

  await page.getByTestId('workspace-line-row-0').click();
  await expect(page.getByTestId('details-description-input')).toHaveValue(/line/i);
  await page.getByTestId('details-description-input').fill('Workspace detail line 1');
  await page.getByTestId('details-quantity-input').fill('3');
  await expect(page.getByTestId('summary-selling-price')).not.toHaveText(baselineSelling);

  await page.getByRole('button', { name: '+ Add Line Item' }).click();
  await page.getByTestId('workspace-line-row-1').click();
  await expect(page.getByTestId('details-description-input')).toHaveValue('');

  await page.getByTestId('details-description-input').fill('Workspace detail line 2');

  await page.getByTestId('workspace-line-row-0').click();

  await expect(page.getByTestId('details-tab-production')).toBeVisible();
  await page.getByTestId('details-tab-production').click();
  await expect(page.getByTestId('details-production-panel')).toBeVisible();
  await expect(page.getByTestId('production-source-value')).not.toHaveText('-');
  await expect(page.getByTestId('production-version-value')).not.toHaveText('-');
  await expect(page.getByTestId('production-crew-value')).toHaveText('2');
  await expect(page.getByTestId('production-rate-value')).toContainText('/hr');
});
