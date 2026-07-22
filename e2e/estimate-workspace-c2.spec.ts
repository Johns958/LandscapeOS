import { expect, test } from '@playwright/test';
import {
  cleanupEstimateWorkspaceItem,
  seedEstimateWorkspaceItem,
  type SeededWorkspaceItem,
} from './helpers/supabase-estimate-workspace-seeding';

let seededItem: SeededWorkspaceItem | null = null;

test.beforeAll(async () => {
  seededItem = await seedEstimateWorkspaceItem();
  console.log(`[e2e seeding c2] workspace item id=${seededItem.id} code=${seededItem.itemCode}`);
});

test.afterAll(async () => {
  if (!seededItem) return;
  await cleanupEstimateWorkspaceItem(seededItem);
  console.log(`[e2e cleanup c2] workspace item id=${seededItem.id}`);
  seededItem = null;
});

test('estimate workspace C.2 interactions', async ({ page, browserName }) => {
  test.setTimeout(120_000);

  if (!seededItem) {
    throw new Error('Workspace seed did not initialize.');
  }

  await page.goto(`/estimates/${seededItem.estimateId}/edit`, {
    waitUntil: 'domcontentloaded',
    timeout: 30_000,
  });

  await expect(page.getByTestId('estimate-workspace-layout')).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: '+ Add Line Item' }).click();
  await expect(page.getByTestId('workspace-grid-row-1')).toBeVisible();

  await page.getByTestId('workspace-cell-description-1').fill('C2 Row 2');
  await page.getByTestId('workspace-cell-quantity-1').fill('2');
  await page.getByTestId('workspace-cell-unit-1').fill('sq ft');
  await page.getByTestId('workspace-cell-unit-price-1').fill('50');
  await page.getByTestId('workspace-cell-notes-1').fill('Keyboard test line');

  const qtyCell = page.getByTestId('workspace-cell-quantity-1');
  await qtyCell.focus();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('workspace-cell-description-1')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('workspace-cell-unit-1')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByTestId('workspace-cell-description-1')).toBeFocused();
  await page.keyboard.press('Escape');

  await page.getByTestId('workspace-grid-row-0').click();
  await page.getByTestId('workspace-grid-row-1').click({ modifiers: ['Shift'] });
  await page.getByTestId('workspace-bulk-duplicate').click();
  await expect(page.getByTestId('workspace-grid-row-2')).toBeVisible();

  await page.getByTestId('workspace-grid-row-1').click();
  await page.getByTestId('workspace-grid-row-2').click({ modifiers: ['Shift'] });
  await page.getByTestId('workspace-bulk-delete').click();
  await expect(page.getByTestId('workspace-grid-row-2')).toBeHidden();

  await page.getByTestId('workspace-expand-row-0').click();
  await expect(page.getByTestId('workspace-expanded-row-0')).toBeVisible();

  await page.getByTestId('workspace-row-menu-0').click();
  await expect(page.getByTestId('workspace-context-menu')).toBeVisible();
  await expect(page.getByTestId('workspace-context-duplicate')).toBeVisible();
  await expect(page.getByTestId('workspace-context-insert_above')).toBeVisible();
  await expect(page.getByTestId('workspace-context-insert_below')).toBeVisible();
  await expect(page.getByTestId('workspace-context-delete')).toBeVisible();
  await expect(page.getByTestId('workspace-context-copy')).toBeVisible();
  await expect(page.getByTestId('workspace-context-paste')).toBeVisible();
  await expect(page.getByTestId('workspace-context-assign_production')).toBeVisible();
  await expect(page.getByTestId('workspace-context-open_pricing')).toBeVisible();
  await page.getByTestId('workspace-context-duplicate').click();
  await expect(page.getByTestId('workspace-grid-row-2')).toBeVisible();

  await page.getByTestId('workspace-cell-description-1').click();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('workspace-cell-description-2')).toBeFocused();

  if (browserName !== 'webkit') {
    const beforeMove = await page.getByTestId('workspace-cell-description-2').inputValue();
    await page
      .getByTestId('workspace-grid-row-2')
      .dragTo(page.getByTestId('workspace-grid-row-0'));
    await expect(page.getByTestId('workspace-cell-description-0')).toHaveValue(beforeMove);
  }

  await expect(page.getByTestId('workspace-bottom-totals')).toBeVisible();

  await page.getByTestId('workspace-cell-description-0').focus();
  await page.keyboard.press('Control+S');
  await expect(page).toHaveURL(new RegExp(`/estimates/${seededItem.estimateId}(/edit)?$`));
});
