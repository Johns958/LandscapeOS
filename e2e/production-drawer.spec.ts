import { expect, test, type Page } from '@playwright/test';
import {
  cleanupSeededProduct,
  getProductionAssignmentSnapshotForProduct,
  seedProductForProductionDrawerTest,
  type SeededProduct,
} from './helpers/supabase-product-seeding';

let seededProduct: SeededProduct | null = null;

function setupDiagnostics(page: Page): void {
  page.on('console', message => {
    console.log(`[browser console] ${message.type()}: ${message.text()}`);
  });

  page.on('pageerror', error => {
    console.log(`[browser error] ${error.message}`);
  });

  page.on('requestfailed', request => {
    const url = request.url();
    const isBenignDevAssetFailure =
      url.includes('/_next/static/') ||
      /\.(woff2?|ttf|otf|eot)(\?|$)/i.test(url) ||
      url.includes('fonts.googleapis.com') ||
      url.includes('fonts.gstatic.com');

    if (isBenignDevAssetFailure) {
      console.log(`[request failed:ignored] ${request.method()} ${url} - ${request.failure()?.errorText}`);
      return;
    }

    console.log(`[request failed] ${request.method()} ${url} - ${request.failure()?.errorText}`);
  });

}

async function openPricingLibraryAndWaitForProducts(page: Page): Promise<void> {
  const productsResponsePromise = page.waitForResponse(
    response =>
      response.url().includes('/rest/v1/estimate_labor_unit_defaults') && response.request().method() === 'GET',
    { timeout: 15_000 }
  );

  const response = await page.goto('/estimates/pricing-library', {
    waitUntil: 'domcontentloaded',
    timeout: 30_000,
  });

  expect(response, 'No response received for /estimates/pricing-library').not.toBeNull();
  expect(response!.status(), 'Bad HTTP status for /estimates/pricing-library').toBeLessThan(400);

  const productsResponse = await productsResponsePromise.catch(() => null);
  if (productsResponse) {
    expect(
      productsResponse.status(),
      `Products API failed: ${productsResponse.status()} ${productsResponse.statusText()}`
    ).toBeLessThan(400);

    await productsResponse.json().catch(() => {
      throw new Error('Products API response was not valid JSON; authentication or RLS may be returning an unexpected payload.');
    });
  } else {
    console.log(
      '[api readiness] estimate_labor_unit_defaults GET response was not observed within timeout; continuing with row visibility checks.'
    );
  }
}

async function clearFiltersAndSearch(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Pricing Library', exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('body')).not.toContainText(/Pricing Library unavailable/i);

  const productionModeSelect = page
    .locator('div.space-y-1')
    .filter({ has: page.locator('label:has-text("Production Mode")') })
    .locator('select')
    .first();
  await expect(productionModeSelect).toBeVisible();
  await expect(productionModeSelect).toBeEnabled();
  await productionModeSelect.selectOption('all');

  const searchInput = page.getByTestId('pricing-library-search-input');
  await expect(searchInput).toBeVisible();
  await searchInput.fill('');
}

async function openSeededGroupById(page: Page, seeded: SeededProduct) {
  const filteredResponsePromise = page.waitForResponse(
    response =>
      response.url().includes('/rest/v1/estimate_labor_unit_defaults') && response.request().method() === 'GET',
    { timeout: 15_000 }
  );

  const searchInput = page.getByTestId('pricing-library-search-input');
  await searchInput.fill(seeded.productName);

  await filteredResponsePromise.catch(() => null);
  await page.waitForTimeout(250);

  const groupRow = page.locator(`[data-testid="product-row"][data-product-id="${seeded.id}"]`).first();
  await expect(groupRow, `Seeded group row id=${seeded.id} did not render`).toBeVisible({ timeout: 30_000 });
  await groupRow.getByTestId('open-product').click();

  const variationRow = page.locator(`[data-testid="product-variation-row"][data-product-id="${seeded.id}"]`).first();
  await expect(variationRow, `Seeded variation row id=${seeded.id} did not render`).toBeVisible({ timeout: 30_000 });
  return variationRow;
}

test('production drawer save actions keep state and restore assignment', async ({ page }) => {
  test.setTimeout(120_000);
  setupDiagnostics(page);

  if (!seededProduct) {
    throw new Error('Seeded product was not created. Check seeding logs and Supabase credentials.');
  }

  const seeded = seededProduct;

  await openPricingLibraryAndWaitForProducts(page);
  await clearFiltersAndSearch(page);
  const variationRow = await openSeededGroupById(page, seededProduct);

  await variationRow.getByRole('button', { name: 'Production' }).click();

  const drawer = page.getByTestId('production-drawer');
  await expect(drawer).toBeVisible();

  await drawer.getByTestId('production-mode-none').click();
  await expect(drawer.getByTestId('production-none-message')).toContainText(
    'This item will not use automatic production calculations.'
  );

  const noProductionSaveResponsePromise = page.waitForResponse(
    response =>
      response.request().method() === 'POST' &&
      response.url().includes('/rest/v1/pricing_library_production_assignments'),
    { timeout: 30_000 }
  );

  await drawer.getByTestId('production-save-keep-open').click();
  const noProductionSaveResponse = await noProductionSaveResponsePromise;
  expect(noProductionSaveResponse.status(), 'No-production save request failed').toBeLessThan(400);

  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('heading', { name: seededProduct.productName })).toBeVisible();
  await expect(drawer.getByText('Assignment mode: No Production')).toBeVisible();
  const currentAssignmentValue = drawer
    .locator('p')
    .filter({ hasText: 'Current Assignment' })
    .locator('xpath=following-sibling::p[1]');
  await expect(currentAssignmentValue).toHaveText('No Production Assigned');

  await expect.poll(async () => {
    const snapshot = await getProductionAssignmentSnapshotForProduct(seeded.id);
    return snapshot?.profileMode ?? null;
  }, {
    timeout: 15_000,
    message: 'Expected persisted assignment mode to be none after Save & Keep Open.',
  }).toBe('none');

  await drawer.getByTestId('production-save-close').click();
  await expect(drawer).toBeHidden();

  await variationRow.getByRole('button', { name: 'Production' }).click();
  await expect(drawer).toBeVisible();
  await expect(drawer.getByTestId('production-mode-none')).toHaveClass(/bg-slate-900/);

  await drawer.getByTestId('production-mode-template').click();
  const templateSelect = drawer.locator('label:has-text("Template") select').first();
  await expect(templateSelect).toBeVisible();
  const optionValues = await templateSelect.locator('option').allTextContents();
  expect(optionValues.length, 'Expected at least one production template option').toBeGreaterThan(1);
  await templateSelect.selectOption({ index: 1 });

  await expect(drawer.getByTestId('production-source-name')).toHaveText('T&J Company Standard');
  await expect(drawer.getByTestId('production-source-version')).toHaveText('Current Company Standard');

  await drawer.getByTestId('production-save-keep-open').click();
  await expect(drawer).toBeVisible();

  await drawer.getByTestId('production-mode-custom').click();
  await drawer.getByLabel('Profile Name').fill(`E2E Custom Source ${Date.now()}`);
  await drawer.getByTestId('production-save-close').click();
  await expect(drawer).toBeHidden();

  await variationRow.getByRole('button', { name: 'Production' }).click();
  await expect(drawer).toBeVisible();
  await expect(drawer.getByTestId('production-mode-custom')).toHaveClass(/bg-violet-700/);
  await expect(drawer.getByTestId('production-source-name')).toHaveText('T&J Company Standard');
  await expect(drawer.getByTestId('production-source-version')).toHaveText('Current Company Standard');
});

test.beforeAll(async () => {
  seededProduct = await seedProductForProductionDrawerTest();
  console.log(`[e2e seeding] created product id=${seededProduct.id} name="${seededProduct.productName}"`);
});

test.afterAll(async () => {
  if (!seededProduct) {
    console.log('[e2e cleanup] skipped because seeding did not create a product record.');
    return;
  }

  try {
    const cleanup = await cleanupSeededProduct(seededProduct);
    console.log(`[e2e cleanup] deleted=${cleanup.deleted} productId=${cleanup.productId}`);
  } finally {
    seededProduct = null;
  }
});
