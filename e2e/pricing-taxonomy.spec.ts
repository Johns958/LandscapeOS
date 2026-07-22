import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const PRODUCTION_PROJECT_REF = 'seotisgafytmjdddxvrj';
const REQUIRED_E2E_URL_ENV = 'E2E_SUPABASE_URL';
const REQUIRED_E2E_SERVICE_ROLE_ENV = 'E2E_SUPABASE_SERVICE_ROLE_KEY';
const TEST_MARKER = 'E2E_PRICING_TAXONOMY';

let cachedDotEnvLocal: Record<string, string> | null = null;

type SeededPricingItem = {
  id: string;
  service: string;
  itemCode: string;
};

type CreatedTaxonomyNames = {
  categoryName: string;
  subcategoryName: string;
  itemGroupName: string;
};

let seededPricingItem: SeededPricingItem | null = null;
let createdNames: CreatedTaxonomyNames | null = null;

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
  const e2eServiceRole = getEnvValue(REQUIRED_E2E_SERVICE_ROLE_ENV);
  if (e2eServiceRole) return e2eServiceRole;

  throw new Error(`Missing required E2E service-role credential. Set ${REQUIRED_E2E_SERVICE_ROLE_ENV}.`);
}

function createSupabaseAdminClient() {
  return createClient(resolveSupabaseUrl(), resolveServiceRoleKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function seedPricingItemForAssignment(): Promise<SeededPricingItem> {
  const timestamp = Date.now();
  const entropy = randomUUID().slice(0, 8);
  const service = `E2E Taxonomy Item ${timestamp}-${entropy}`;
  const itemCode = `GEN-${String(timestamp % 1_000_000).padStart(6, '0')}`;

  const client = createSupabaseAdminClient();

  const { data, error } = await client
    .from('estimate_labor_unit_defaults')
    .insert({
      item_code: itemCode,
      estimate_type: 'Residential Landscape',
      service,
      description: `${TEST_MARKER}:${timestamp}`,
      specification: 'E2E Size',
      unit: 'each',
      material_cost_per_unit: 10,
      labor_hours_per_unit: 0.5,
      labor_rate: 45,
      equipment_cost_per_unit: 0,
      unit_price: 25,
      supplier: 'E2E Supplier',
      manufacturer: 'E2E Manufacturer',
      active: true,
      is_active: true,
      pricing_status: 'Active',
      pricing_reviewed_at: new Date().toISOString(),
      favorite: false,
      usage_count: 0,
    })
    .select('id,item_code,service')
    .single();

  if (error) {
    throw new Error(`Failed to seed pricing item: ${error.message}`);
  }

  if (!data?.id) {
    throw new Error('Seeded pricing item missing id.');
  }

  return {
    id: data.id,
    itemCode: data.item_code,
    service: data.service,
  };
}

async function cleanupSeededData() {
  const client = createSupabaseAdminClient();

  if (seededPricingItem) {
    await client
      .from('pricing_taxonomy_item_group_assignments')
      .delete()
      .eq('pricing_library_item_id', seededPricingItem.id);
  }

  if (createdNames) {
    const groupsResult = await client
      .from('pricing_taxonomy_item_groups')
      .select('id')
      .eq('name', createdNames.itemGroupName);

    const groupIds = (groupsResult.data ?? []).map((row) => row.id);
    if (groupIds.length > 0) {
      await client
        .from('pricing_taxonomy_item_group_assignments')
        .delete()
        .in('item_group_id', groupIds);

      await client
        .from('pricing_taxonomy_item_groups')
        .delete()
        .in('id', groupIds);
    }

    const subcategoriesResult = await client
      .from('pricing_taxonomy_subcategories')
      .select('id')
      .eq('name', createdNames.subcategoryName);

    const subcategoryIds = (subcategoriesResult.data ?? []).map((row) => row.id);
    if (subcategoryIds.length > 0) {
      await client
        .from('pricing_taxonomy_subcategories')
        .delete()
        .in('id', subcategoryIds);
    }

    const categoriesResult = await client
      .from('pricing_taxonomy_categories')
      .select('id')
      .eq('name', createdNames.categoryName);

    const categoryIds = (categoriesResult.data ?? []).map((row) => row.id);
    if (categoryIds.length > 0) {
      await client
        .from('pricing_taxonomy_categories')
        .delete()
        .in('id', categoryIds);
    }
  }

  if (seededPricingItem) {
    await client
      .from('estimate_labor_unit_defaults')
      .delete()
      .eq('id', seededPricingItem.id);
  }

  seededPricingItem = null;
  createdNames = null;
}

test.beforeAll(async () => {
  seededPricingItem = await seedPricingItemForAssignment();
});

test.afterAll(async () => {
  await cleanupSeededData();
});

test('pricing taxonomy CRUD and assignment workflow', async ({ page }) => {
  test.setTimeout(120_000);

  if (!seededPricingItem) {
    throw new Error('Seeded pricing item is missing.');
  }

  const suffix = `${Date.now()}-${randomUUID().slice(0, 6)}`;
  const categoryName = `E2E Category ${suffix}`;
  const subcategoryName = `E2E Subcategory ${suffix}`;
  const itemGroupName = `E2E Group ${suffix}`;

  createdNames = { categoryName, subcategoryName, itemGroupName };

  await page.goto('/estimates/pricing-taxonomy/categories');
  await expect(page.getByRole('heading', { name: 'Pricing Taxonomy: Categories' })).toBeVisible();

  const categoryNameInput = page.getByTestId('taxonomy-category-name-input');
  await categoryNameInput.fill(categoryName);
  await expect(categoryNameInput).toHaveValue(categoryName);
  await page.getByTestId('taxonomy-category-estimate-type-select').selectOption('Residential Landscape');
  await page.getByTestId('taxonomy-category-save-button').click();

  const categoryRequiredAlert = page.getByRole('alert').filter({ hasText: 'Category name is required.' });
  if (await categoryRequiredAlert.isVisible().catch(() => false)) {
    await categoryNameInput.fill(categoryName);
    await page.getByTestId('taxonomy-category-save-button').click();
  }

  await expect(page.getByText(categoryName).first()).toBeVisible();

  await page.goto('/estimates/pricing-taxonomy/subcategories');
  await expect(page.getByRole('heading', { name: 'Pricing Taxonomy: Subcategories' })).toBeVisible();

  const categoryOptionValue = await page
    .locator('[data-testid="taxonomy-subcategory-category-select"] option', { hasText: categoryName })
    .first()
    .getAttribute('value');
  expect(categoryOptionValue).toBeTruthy();
  await page.getByTestId('taxonomy-subcategory-category-select').selectOption(String(categoryOptionValue));
  const subcategoryNameInput = page.getByTestId('taxonomy-subcategory-name-input');
  await subcategoryNameInput.fill(subcategoryName);
  await expect(subcategoryNameInput).toHaveValue(subcategoryName);
  await page.getByTestId('taxonomy-subcategory-save-button').click();

  const subcategoryRequiredAlert = page.getByRole('alert').filter({ hasText: 'Subcategory name is required.' });
  if (await subcategoryRequiredAlert.isVisible().catch(() => false)) {
    await subcategoryNameInput.fill(subcategoryName);
    await page.getByTestId('taxonomy-subcategory-save-button').click();
  }

  await expect(page.getByText(subcategoryName).first()).toBeVisible();

  await page.goto('/estimates/pricing-taxonomy/item-groups');
  await expect(page.getByRole('heading', { name: 'Pricing Taxonomy: Item Groups' })).toBeVisible();

  const subcategoryOptionValue = await page
    .locator('[data-testid="taxonomy-item-group-subcategory-select"] option', { hasText: subcategoryName })
    .first()
    .getAttribute('value');
  expect(subcategoryOptionValue).toBeTruthy();
  await page.getByTestId('taxonomy-item-group-subcategory-select').selectOption(String(subcategoryOptionValue));
  const itemGroupNameInput = page.getByTestId('taxonomy-item-group-name-input');
  await itemGroupNameInput.fill(itemGroupName);
  await expect(itemGroupNameInput).toHaveValue(itemGroupName);
  await page.getByTestId('taxonomy-item-group-save-button').click();

  const itemGroupRequiredAlert = page.getByRole('alert').filter({ hasText: 'Item group name is required.' });
  if (await itemGroupRequiredAlert.isVisible().catch(() => false)) {
    await itemGroupNameInput.fill(itemGroupName);
    await page.getByTestId('taxonomy-item-group-save-button').click();
  }

  const itemGroupRow = page
    .locator('[data-testid^="taxonomy-item-group-row-"]')
    .filter({ hasText: itemGroupName })
    .first();

  await expect(itemGroupRow).toBeVisible();

  await itemGroupRow.getByRole('button', { name: 'Assign Item' }).click();
  await page.getByTestId('taxonomy-assignment-group-select').selectOption({ label: itemGroupName });
  await page.getByTestId('taxonomy-assignment-search-input').fill(seededPricingItem.service);

  const seededRow = page.getByTestId(`taxonomy-assignment-item-row-${seededPricingItem.id}`);
  await expect(seededRow).toBeVisible({ timeout: 15_000 });
  await seededRow.getByRole('button', { name: 'Assign' }).click();

  await expect(page.getByText(new RegExp(`Assigned "${seededPricingItem.service}" to "${itemGroupName}"`))).toBeVisible();
  await expect(seededRow).toContainText(itemGroupName);

  await itemGroupRow.getByRole('button', { name: 'Archive' }).click();
  await expect(itemGroupRow).toContainText('Archived');

  await itemGroupRow.getByRole('button', { name: 'Restore' }).click();
  await expect(itemGroupRow).toContainText('Active');
});
