import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

type SeededAutocompleteItem = {
  id: string;
  itemCode: string;
  service: string;
  estimateType: string;
  unit: string;
  description: string;
  productionUnitCode: string;
  customerId: string;
};

const TEST_MARKER = 'E2E_ESTIMATE_AUTOCOMPLETE_SEED';
const PRODUCTION_PROJECT_REF = 'seotisgafytmjdddxvrj';
const REQUIRED_E2E_URL_ENV = 'E2E_SUPABASE_URL';
const REQUIRED_E2E_SERVICE_ROLE_ENV = 'E2E_SUPABASE_SERVICE_ROLE_KEY';

let loggedProjectRef: string | null = null;

let cachedDotEnvLocal: Record<string, string> | null = null;
let seededItem: SeededAutocompleteItem | null = null;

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
  const url = resolveSupabaseUrl();
  const projectRef = new URL(url).hostname.split('.')[0];
  if (loggedProjectRef !== projectRef) {
    console.log(`[e2e guard] using Supabase test project ref=${projectRef}`);
    loggedProjectRef = projectRef;
  }

  return createClient(url, resolveServiceRoleKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function seedAutocompleteItem(): Promise<SeededAutocompleteItem> {
  const timestamp = Date.now();
  const suffix = String(timestamp % 1_000_000).padStart(6, '0');
  const entropy = randomUUID().slice(0, 8);
  const service = `E2E Auto Seed ${timestamp}-${entropy}`;
  const itemCode = `GEN-${suffix}`;
  const estimateType = 'Residential Landscape';
  const unit = 'each';
  const description = `${TEST_MARKER}:${timestamp}-${entropy}`;
  const customerLabel = `E2E Customer ${timestamp}-${entropy}`;

  const client = createSupabaseAdminClient();
  const unitLookup = await client
    .from('production_units')
    .select('code')
    .eq('active', true)
    .limit(1)
    .maybeSingle();

  if (unitLookup.error) {
    throw new Error(`Failed to resolve production unit code: ${unitLookup.error.message}`);
  }

  const productionUnitCode = unitLookup.data?.code;
  if (!productionUnitCode) {
    throw new Error('No active production unit code is available for deterministic production seeding.');
  }

  const payload = {
    item_code: itemCode,
    estimate_type: estimateType,
    service,
    description,
    specification: 'E2E Spec',
    unit,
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
  };

  const existingCustomer = await client
    .from('customers')
    .select('id')
    .eq('status', 'Active')
    .limit(1)
    .maybeSingle();

  if (existingCustomer.error) {
    throw new Error(`Failed to resolve customer for estimate fixture: ${existingCustomer.error.message}`);
  }

  let customerId = existingCustomer.data?.id ?? null;

  if (!customerId) {
    const customerInsert = await client
      .from('customers')
      .insert({
        first_name: customerLabel,
        last_name: 'Fixture',
        status: 'Active',
        notes: TEST_MARKER,
      })
      .select('id')
      .single();

    if (customerInsert.error || !customerInsert.data?.id) {
      throw new Error(`Failed to seed customer fixture: ${customerInsert.error?.message || 'missing customer id'}`);
    }

    customerId = customerInsert.data.id;
  }

  const { data, error } = await client
    .from('estimate_labor_unit_defaults')
    .insert(payload)
    .select('id,item_code,service,estimate_type,unit,description')
    .single();

  if (error) {
    throw new Error(`Failed to seed autocomplete item: ${error.message}`);
  }

  if (!data?.id) {
    throw new Error('Seeded autocomplete item did not return an id.');
  }

  const nowIso = new Date().toISOString();
  const assignmentInsert = await client
    .from('pricing_library_production_assignments')
    .upsert({
      pricing_library_item_id: data.id,
      profile_mode: 'custom',
      production_template_id: null,
      updated_at: nowIso,
    });

  if (assignmentInsert.error) {
    throw new Error(`Failed to seed production assignment: ${assignmentInsert.error.message}`);
  }

  const profileInsert = await client
    .from('pricing_library_custom_production_profiles')
    .upsert({
      pricing_library_item_id: data.id,
      template_source_id: null,
      profile_name: `E2E Profile ${timestamp}`,
      crew_size: 1,
      production_quantity: 1,
      production_unit: productionUnitCode,
      estimated_labor_hours: 0.5,
      setup_time_minutes: 0,
      cleanup_time_minutes: 0,
      difficulty: 1,
      waste_factor_percent: 0,
      material_yield: 1,
      packaging_unit: null,
      season: null,
      weather_sensitive: false,
      work_environment: 'Outdoor',
      notes: null,
      production_review_status: 'approved',
      production_reviewed_at: nowIso,
      active: true,
      status: 'Active',
      updated_at: nowIso,
    });

  if (profileInsert.error) {
    throw new Error(`Failed to seed production profile: ${profileInsert.error.message}`);
  }

  return {
    id: data.id,
    itemCode: data.item_code,
    service: data.service,
    estimateType: data.estimate_type,
    unit: data.unit,
    description: data.description,
    productionUnitCode,
    customerId,
  };
}

async function cleanupSeededAutocompleteItem(item: SeededAutocompleteItem): Promise<boolean> {
  const client = createSupabaseAdminClient();

  const assignmentDelete = await client
    .from('pricing_library_production_assignments')
    .delete()
    .eq('pricing_library_item_id', item.id);

  if (assignmentDelete.error) {
    throw new Error(`Failed to cleanup production assignment: ${assignmentDelete.error.message}`);
  }

  const profileDelete = await client
    .from('pricing_library_custom_production_profiles')
    .delete()
    .eq('pricing_library_item_id', item.id)
    .eq('production_unit', item.productionUnitCode);

  if (profileDelete.error) {
    throw new Error(`Failed to cleanup production profile: ${profileDelete.error.message}`);
  }

  const { data: existing, error: fetchError } = await client
    .from('estimate_labor_unit_defaults')
    .select('id,item_code,service,estimate_type,unit,description')
    .eq('id', item.id)
    .maybeSingle();

  if (fetchError) {
    throw new Error(`Failed to verify seeded item before cleanup: ${fetchError.message}`);
  }

  if (!existing) {
    return false;
  }

  const isExpected =
    existing.item_code === item.itemCode &&
    existing.service === item.service &&
    existing.estimate_type === item.estimateType &&
    existing.unit === item.unit &&
    existing.description === item.description &&
    existing.description.includes(TEST_MARKER);

  if (!isExpected) {
    throw new Error('Cleanup safeguard blocked delete for autocomplete seed; record no longer matches expected marker/identity.');
  }

  const { error: deleteError } = await client
    .from('estimate_labor_unit_defaults')
    .delete()
    .eq('id', item.id)
    .eq('item_code', item.itemCode)
    .eq('service', item.service)
    .eq('estimate_type', item.estimateType)
    .eq('unit', item.unit)
    .eq('description', item.description);

  if (deleteError) {
    throw new Error(`Failed to cleanup seeded autocomplete item: ${deleteError.message}`);
  }

  return true;
}

test.beforeAll(async () => {
  seededItem = await seedAutocompleteItem();
  console.log(`[e2e seeding] autocomplete item created id=${seededItem.id} code=${seededItem.itemCode}`);
});

test.afterAll(async () => {
  if (!seededItem) {
    console.log('[e2e cleanup] autocomplete item cleanup skipped because seeding did not create a record.');
    return;
  }

  try {
    const deleted = await cleanupSeededAutocompleteItem(seededItem);
    console.log(`[e2e cleanup] autocomplete item deleted=${deleted} id=${seededItem.id}`);
  } finally {
    seededItem = null;
  }
});

test('estimate production integration preserves linked item and production snapshot values', async ({ page }) => {
  test.setTimeout(120_000);

  page.on('console', (message) => {
    if (message.type() === 'error') {
      console.log(`[browser console error] ${message.text()}`);
    }
  });

  page.on('pageerror', (error) => {
    console.log(`[page error] ${error.message}`);
  });

  page.on('requestfailed', (request) => {
    const url = request.url();
    const isBenignDevAssetFailure =
      url.includes('/_next/static/') ||
      /\.(woff2?|ttf|otf|eot)(\?|$)/i.test(url) ||
      url.includes('fonts.googleapis.com') ||
      url.includes('fonts.gstatic.com');

    if (!isBenignDevAssetFailure) {
      console.log(`[request failed] ${request.method()} ${url} - ${request.failure()?.errorText}`);
    }
  });

  try {
    if (!seededItem) {
      throw new Error('Seeded autocomplete item is missing. Check beforeAll seeding logs.');
    }

    await page.goto('/estimates/new');
    await expect(page.getByRole('heading', { name: 'New Estimate' })).toBeVisible();

    const customerSelect = page.locator('select').filter({ has: page.locator('option[value=""]:has-text("Select customer")') }).first();
    await expect(customerSelect).toBeVisible();
    await customerSelect.waitFor({ state: 'visible' });
    await expect.poll(async () => (await customerSelect.locator('option').count()) > 1).toBeTruthy();
    await customerSelect.selectOption(seededItem.customerId);

    const estimateName = page.getByLabel('Estimate Name');
    await estimateName.fill(`Playwright Production ${Date.now()}`);

    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    const createButton = page.getByRole('button', { name: 'Create Estimate' });
    await expect(createButton).toBeVisible();
    await expect(createButton).toBeEnabled();
    await createButton.click();

    await expect(page).toHaveURL(/\/estimates\/[a-f0-9-]+$/i);
    await expect(page.getByRole('link', { name: /Edit estimate/i })).toBeVisible();
    await page.getByRole('link', { name: /Edit estimate/i }).click();
    await expect(page).toHaveURL(/\/estimates\/[a-f0-9-]+\/edit$/i);

    await page.getByRole('button', { name: 'Line Items' }).click();
    const activeLineEditor = page
      .locator('[data-testid^="estimate-line-item-"]')
      .filter({ hasText: '(Active Editor)' })
      .first();
    await expect(activeLineEditor).toBeVisible({ timeout: 15_000 });

    const itemLabel = activeLineEditor.locator('label:has-text("Item")').first();
    const itemInput = itemLabel.locator('input').first();
    await itemInput.fill('');
    await itemInput.fill(seededItem.service);

    const autocompleteOption = itemLabel.locator('div button', { hasText: seededItem.itemCode }).first();
    await expect(autocompleteOption).toBeVisible({ timeout: 15_000 });
    await autocompleteOption.click();

    const line = activeLineEditor;
    await expect(line.getByText('Linked')).toBeVisible();
    await expect(line.getByRole('button', { name: /Recalculate Production/i })).toBeVisible();

    await page.getByRole('button', { name: /Save changes/i }).click();
    await expect(page).toHaveURL(/\/estimates\/[a-f0-9-]+$/i);
    await expect(page.getByRole('link', { name: /Edit estimate/i })).toBeVisible();
    await page.getByRole('link', { name: /Edit estimate/i }).click();
    await expect(page).toHaveURL(/\/estimates\/[a-f0-9-]+\/edit$/i);

    await page.getByRole('button', { name: 'Line Items' }).click();
    const persistedActiveEditor = page
      .locator('[data-testid^="estimate-line-item-"]')
      .filter({ hasText: '(Active Editor)' })
      .first();
    await expect(persistedActiveEditor).toBeVisible({ timeout: 15_000 });

    const persistedItemInput = persistedActiveEditor.locator('label:has-text("Item") input').first();
    await expect(persistedItemInput).toHaveValue(seededItem.service);
    const recalcButton = persistedActiveEditor.getByRole('button', { name: /Recalculate Production/i }).first();
    await expect(recalcButton).toBeVisible();
    await recalcButton.click();
    await expect(page.getByText(/Production:\s*1\s+/i)).toBeVisible();
  } catch (error) {
    const currentUrl = page.url();
    const title = await page.title().catch(() => '');
    const headingTexts = await page.getByRole('heading').allTextContents().catch(() => [] as string[]);

    console.log(`[diagnostic] URL=${currentUrl}`);
    console.log(`[diagnostic] Title=${title}`);
    console.log(`[diagnostic] Headings=${headingTexts.join(' | ')}`);

    await page.screenshot({ path: 'test-results/estimate-production-diagnostic.png', fullPage: true }).catch(() => {});
    throw error;
  }
});
