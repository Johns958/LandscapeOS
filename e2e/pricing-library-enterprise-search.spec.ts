import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  cleanupSeededProduct,
  seedProductForProductionDrawerTest,
  type SeededProduct,
} from './helpers/supabase-product-seeding';

type TaxonomySeed = {
  categoryId: string;
  subcategoryId: string;
  itemGroupId: string;
  categoryName: string;
  subcategoryName: string;
  itemGroupName: string;
};

type PartialTaxonomySeed = {
  categoryId?: string;
  subcategoryId?: string;
  itemGroupId?: string;
};

let cachedDotEnvLocal: Record<string, string> | null = null;
const PRODUCTION_PROJECT_REF = 'seotisgafytmjdddxvrj';
const REQUIRED_E2E_URL_ENV = 'E2E_SUPABASE_URL';
const REQUIRED_E2E_SERVICE_ROLE_ENV = 'E2E_SUPABASE_SERVICE_ROLE_KEY';
let assignedSeed: SeededProduct | null = null;
let unassignedSeed: SeededProduct | null = null;
let taxonomySeed: TaxonomySeed | null = null;
let assignedSeedDescription = '';
let partialTaxonomySeed: PartialTaxonomySeed | null = null;

function readDotEnvLocal(): Record<string, string> {
  if (cachedDotEnvLocal) return cachedDotEnvLocal;

  const envFile = join(process.cwd(), '.env.local');
  if (!existsSync(envFile)) {
    cachedDotEnvLocal = {};
    return cachedDotEnvLocal;
  }

  const parsed: Record<string, string> = {};
  const content = readFileSync(envFile, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const equalsIndex = line.indexOf('=');
    if (equalsIndex <= 0) continue;

    const key = line.slice(0, equalsIndex).trim();
    const value = line.slice(equalsIndex + 1).trim().replace(/^['\"]|['\"]$/g, '');
    parsed[key] = value;
  }

  cachedDotEnvLocal = parsed;
  return parsed;
}

function getEnvValue(name: string): string | undefined {
  return process.env[name] || readDotEnvLocal()[name] || undefined;
}

function resolveSupabaseUrl(): string {
  const url = getEnvValue(REQUIRED_E2E_URL_ENV);
  if (!url) {
    throw new Error(`Missing required E2E Supabase URL. Set ${REQUIRED_E2E_URL_ENV} to a disposable test project.`);
  }

  const normalized = url.toLowerCase();
  if (normalized.includes(PRODUCTION_PROJECT_REF)) {
    throw new Error(`E2E run blocked: ${REQUIRED_E2E_URL_ENV} points to protected production project ${PRODUCTION_PROJECT_REF}.`);
  }

  const host = new URL(url).hostname.toLowerCase();
  if (!host.endsWith('.supabase.co')) {
    throw new Error(`E2E run blocked: ${REQUIRED_E2E_URL_ENV} must target a Supabase project host.`);
  }

  return url;
}

function resolveServiceRoleKey(): string {
  const key = getEnvValue(REQUIRED_E2E_SERVICE_ROLE_ENV);
  if (key) return key;

  throw new Error(`Missing required E2E service-role credential. Set ${REQUIRED_E2E_SERVICE_ROLE_ENV} for Playwright seeding.`);
}

function createSupabaseAdminClient() {
  const url = resolveSupabaseUrl();
  const key = resolveServiceRoleKey();

  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function waitForEnterpriseResponse(page: Page): Promise<void> {
  await page.waitForResponse(
    response =>
      response.url().includes('/rest/v1/rpc/search_pricing_library_enterprise') &&
      response.request().method() === 'POST',
    { timeout: 20_000 }
  );
}

async function performAndWaitForEnterpriseResponse(page: Page, action: () => Promise<unknown> | unknown): Promise<void> {
  await Promise.all([
    waitForEnterpriseResponse(page),
    Promise.resolve(action()),
  ]);
}

async function ensureAdvancedFiltersVisible(page: Page): Promise<void> {
  const categorySelect = page.getByLabel('Category').first();
  const isVisible = await categorySelect.isVisible().catch(() => false);
  if (!isVisible) {
    await page.getByRole('button', { name: 'Show Advanced Filters' }).first().click();
    await expect(categorySelect).toBeVisible();
  }
}

async function seedTaxonomyAssignment(itemId: string): Promise<TaxonomySeed> {
  const client = createSupabaseAdminClient();
  const unique = `${Date.now()}-${randomUUID().slice(0, 6)}`;

  const categoryName = `E2E Category ${unique}`;
  const subcategoryName = `E2E Subcategory ${unique}`;
  const itemGroupName = `E2E Group ${unique}`;

  const categoryInsert = await client
    .from('pricing_taxonomy_categories')
    .insert({ name: categoryName, estimate_type: 'Residential Landscape', archived: false })
    .select('id,name')
    .single();

  if (categoryInsert.error || !categoryInsert.data?.id) {
    throw new Error(`Failed to seed taxonomy category: ${categoryInsert.error?.message || 'unknown'}`);
  }
  partialTaxonomySeed = { categoryId: categoryInsert.data.id };

  const subcategoryInsert = await client
    .from('pricing_taxonomy_subcategories')
    .insert({ category_id: categoryInsert.data.id, name: subcategoryName, archived: false })
    .select('id,name')
    .single();

  if (subcategoryInsert.error || !subcategoryInsert.data?.id) {
    throw new Error(`Failed to seed taxonomy subcategory: ${subcategoryInsert.error?.message || 'unknown'}`);
  }
  partialTaxonomySeed = { ...partialTaxonomySeed, subcategoryId: subcategoryInsert.data.id };

  const groupInsert = await client
    .from('pricing_taxonomy_item_groups')
    .insert({ subcategory_id: subcategoryInsert.data.id, name: itemGroupName, archived: false })
    .select('id,name')
    .single();

  if (groupInsert.error || !groupInsert.data?.id) {
    throw new Error(`Failed to seed taxonomy item group: ${groupInsert.error?.message || 'unknown'}`);
  }
  partialTaxonomySeed = { ...partialTaxonomySeed, itemGroupId: groupInsert.data.id };

  const assignmentUpsert = await client
    .from('pricing_taxonomy_item_group_assignments')
    .upsert({
      pricing_library_item_id: itemId,
      item_group_id: groupInsert.data.id,
      updated_at: new Date().toISOString(),
    });

  if (assignmentUpsert.error) {
    throw new Error(`Failed to assign taxonomy group: ${assignmentUpsert.error.message}`);
  }

  return {
    categoryId: categoryInsert.data.id,
    subcategoryId: subcategoryInsert.data.id,
    itemGroupId: groupInsert.data.id,
    categoryName,
    subcategoryName,
    itemGroupName,
  };
}

async function fetchItemDescription(itemId: string): Promise<string> {
  const client = createSupabaseAdminClient();
  const result = await client
    .from('estimate_labor_unit_defaults')
    .select('description')
    .eq('id', itemId)
    .single();

  if (result.error) {
    throw new Error(`Failed to load seeded item description: ${result.error.message}`);
  }

  return String(result.data.description || '');
}

async function cleanupTaxonomySeed(seed: TaxonomySeed, itemId: string): Promise<void> {
  const client = createSupabaseAdminClient();

  await client
    .from('pricing_taxonomy_item_group_assignments')
    .delete()
    .eq('pricing_library_item_id', itemId)
    .eq('item_group_id', seed.itemGroupId);

  await client
    .from('pricing_taxonomy_item_groups')
    .delete()
    .eq('id', seed.itemGroupId);

  await client
    .from('pricing_taxonomy_subcategories')
    .delete()
    .eq('id', seed.subcategoryId);

  await client
    .from('pricing_taxonomy_categories')
    .delete()
    .eq('id', seed.categoryId);
}

async function cleanupPartialTaxonomySeed(partial: PartialTaxonomySeed): Promise<void> {
  const client = createSupabaseAdminClient();

  if (partial.itemGroupId) {
    await client
      .from('pricing_taxonomy_item_group_assignments')
      .delete()
      .eq('item_group_id', partial.itemGroupId);

    await client
      .from('pricing_taxonomy_item_groups')
      .delete()
      .eq('id', partial.itemGroupId);
  }

  if (partial.subcategoryId) {
    await client
      .from('pricing_taxonomy_subcategories')
      .delete()
      .eq('id', partial.subcategoryId);
  }

  if (partial.categoryId) {
    await client
      .from('pricing_taxonomy_categories')
      .delete()
      .eq('id', partial.categoryId);
  }
}

test.beforeAll(async () => {
  assignedSeed = await seedProductForProductionDrawerTest();
  unassignedSeed = await seedProductForProductionDrawerTest();

  taxonomySeed = await seedTaxonomyAssignment(assignedSeed.id);
  assignedSeedDescription = await fetchItemDescription(assignedSeed.id);
});

test.afterAll(async () => {
  try {
    if (assignedSeed && taxonomySeed) {
      await cleanupTaxonomySeed(taxonomySeed, assignedSeed.id);
    } else if (partialTaxonomySeed) {
      await cleanupPartialTaxonomySeed(partialTaxonomySeed);
    }
  } finally {
    if (assignedSeed) {
      await cleanupSeededProduct(assignedSeed);
      assignedSeed = null;
    }

    if (unassignedSeed) {
      await cleanupSeededProduct(unassignedSeed);
      unassignedSeed = null;
    }

    taxonomySeed = null;
    partialTaxonomySeed = null;
  }
});

test('PL-2 enterprise search and filtering supports taxonomy, status, clear, pagination, and persistence', async ({ page }) => {
  test.setTimeout(180_000);

  if (!assignedSeed || !unassignedSeed || !taxonomySeed) {
    throw new Error('Seed records were not created.');
  }

  const seededAssigned = assignedSeed;
  const seededUnassigned = unassignedSeed;
  const seededTaxonomy = taxonomySeed;

  await page.goto('/estimates/pricing-library', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Pricing Library', exact: true })).toBeVisible({ timeout: 30_000 });

  const searchInput = page.getByTestId('pricing-library-search-input');

  await performAndWaitForEnterpriseResponse(page, () => searchInput.fill(seededAssigned.itemCode));
  await expect(page.locator(`[data-testid="product-row"][data-product-id="${seededAssigned.id}"]`).first()).toBeVisible();

  const descriptionProbe = assignedSeedDescription.split(' ').slice(-1)[0] || assignedSeedDescription;
  await performAndWaitForEnterpriseResponse(page, () => searchInput.fill(descriptionProbe));
  await expect(page.locator(`[data-testid="product-row"][data-product-id="${seededAssigned.id}"]`).first()).toBeVisible();

  await ensureAdvancedFiltersVisible(page);

  const categorySelect = page.getByLabel('Category').first();
  await performAndWaitForEnterpriseResponse(page, () => categorySelect.selectOption({ label: seededTaxonomy.categoryName }));

  const subcategorySelect = page.getByLabel('Subcategory').first();
  await performAndWaitForEnterpriseResponse(page, () => subcategorySelect.selectOption({ label: seededTaxonomy.subcategoryName }));

  const groupSelect = page.getByLabel('Item Group').first();
  await performAndWaitForEnterpriseResponse(page, () => groupSelect.selectOption({ label: seededTaxonomy.itemGroupName }));

  await performAndWaitForEnterpriseResponse(page, () => searchInput.fill(seededAssigned.itemCode));
  await expect(page.locator(`[data-testid="product-row"][data-product-id="${seededAssigned.id}"]`).first()).toBeVisible();

  await performAndWaitForEnterpriseResponse(page, () => page.getByLabel('Active Status').first().selectOption('inactive'));
  await expect(page.locator(`[data-testid="product-row"][data-product-id="${seededAssigned.id}"]`).first()).toBeHidden();

  await performAndWaitForEnterpriseResponse(page, () => page.getByLabel('Active Status').first().selectOption('active'));
  await expect(page.locator(`[data-testid="product-row"][data-product-id="${seededAssigned.id}"]`).first()).toBeVisible();

  const nextPageButton = page.getByRole('button', { name: 'Next' }).first();
  if (await nextPageButton.isEnabled()) {
    await performAndWaitForEnterpriseResponse(page, () => nextPageButton.click());
    await expect(page.getByTestId('pricing-library-page-indicator')).toContainText('Page 2');
  }

  const openProductButton = page.locator(`[data-testid="product-row"][data-product-id="${seededAssigned.id}"]`).first().getByTestId('open-product');
  await openProductButton.click();
  const modal = page.getByRole('dialog', { name: /Item Variations/i });
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: 'Close' }).click();
  await expect(modal).toBeHidden();
  await expect(searchInput).toHaveValue(seededAssigned.itemCode);

  await performAndWaitForEnterpriseResponse(page, () => page.getByRole('button', { name: 'Clear All Filters' }).click());
  await expect(searchInput).toHaveValue('');

  await ensureAdvancedFiltersVisible(page);
  await performAndWaitForEnterpriseResponse(page, () => page.getByLabel('Show Legacy Unassigned Only').first().check());

  await performAndWaitForEnterpriseResponse(page, () => searchInput.fill(seededUnassigned.itemCode));
  await expect(page.locator(`[data-testid="product-row"][data-product-id="${seededUnassigned.id}"]`).first()).toBeVisible();
  await expect(page.locator(`[data-testid="product-row"][data-product-id="${seededAssigned.id}"]`).first()).toBeHidden();
});

test('PL-2 pricing library layout matches approved structure', async ({ page }) => {
  test.setTimeout(120_000);

  await page.goto('/estimates/pricing-library', { waitUntil: 'domcontentloaded' });

  await expect(page.getByRole('heading', { name: 'Pricing Library', exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('pricing-library-search-input')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Clear All Filters' })).toBeVisible();
  await expect(page.getByRole('button', { name: '+ New Pricing Item' })).toBeVisible();

  await ensureAdvancedFiltersVisible(page);
  await expect(page.getByLabel('Category').first()).toBeVisible();
  await expect(page.getByLabel('Subcategory').first()).toBeVisible();
  await expect(page.getByLabel('Item Group').first()).toBeVisible();
  await expect(page.getByLabel('Active Status').first()).toBeVisible();
  await expect(page.getByTestId('pricing-library-status-filter')).toBeVisible();
  await expect(page.getByLabel('Favorites').first()).toBeVisible();
  await expect(page.getByLabel('Show Legacy Unassigned Only').first()).toBeVisible();
  await expect(page.getByLabel('Sort Field').first()).toBeVisible();
  await expect(page.getByLabel('Sort Direction').first()).toBeVisible();

  await expect(page.getByRole('columnheader', { name: 'Favorite' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Item Code' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Item / Service' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Description' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Size / Specification' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Unit' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Material Cost' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Labor Cost' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Equipment Cost' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Sell Price' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Supplier' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Group Source' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Status' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Actions' })).toBeVisible();

  await expect(page.getByText('Sort by')).toBeVisible();
  await expect(page.getByText('Page Size')).toBeVisible();
  await expect(page.getByTestId('pricing-library-page-indicator')).toContainText(/Page\s+\d+\s+of\s+\d+/i);
});
