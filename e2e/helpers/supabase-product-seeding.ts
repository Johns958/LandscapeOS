import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Database } from '../../src/types/database.generated';

const TEST_NOTE_MARKER = 'E2E_PRODUCTION_DRAWER_SEED';
const PRODUCTION_PROJECT_REF = 'seotisgafytmjdddxvrj';
const REQUIRED_E2E_URL_ENV = 'E2E_SUPABASE_URL';
const REQUIRED_E2E_SERVICE_ROLE_ENV = 'E2E_SUPABASE_SERVICE_ROLE_KEY';

let loggedProjectRef: string | null = null;

let cachedDotEnvLocal: Record<string, string> | null = null;

export type SeededProduct = {
  id: string;
  itemCode: string;
  productName: string;
  estimateType: string;
  unit: string;
  serviceRoleEnvName: string;
  seededTemplateId: string;
  seededTemplateName: string;
};

export type ProductCleanupResult = {
  deleted: boolean;
  productId: string;
};

export type ProductionAssignmentSnapshot = {
  pricingLibraryItemId: string;
  profileMode: string | null;
  productionTemplateId: string | null;
};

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
  const runtimeValue = process.env[name];
  if (runtimeValue) return runtimeValue;

  const dotenvValue = readDotEnvLocal()[name];
  if (dotenvValue) return dotenvValue;

  return undefined;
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

function resolveServiceRoleKey(): { key: string; envName: string } {
  const e2eKey = getEnvValue(REQUIRED_E2E_SERVICE_ROLE_ENV);
  if (e2eKey) return { key: e2eKey, envName: REQUIRED_E2E_SERVICE_ROLE_ENV };

  throw new Error(
    `Missing required E2E service-role credential. Set ${REQUIRED_E2E_SERVICE_ROLE_ENV} for Playwright seeding.`
  );
}

function formatErrorChain(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  let depth = 0;

  while (current && depth < 5) {
    if (current instanceof Error) {
      parts.push(current.message);
      current = (current as Error & { cause?: unknown }).cause;
      depth += 1;
      continue;
    }

    if (typeof current === 'object') {
      const record = current as Record<string, unknown>;
      const message = typeof record.message === 'string' ? record.message : JSON.stringify(record);
      parts.push(message);
      current = record.cause;
      depth += 1;
      continue;
    }

    parts.push(String(current));
    break;
  }

  return parts.filter(Boolean).join(' -> ');
}

function createSupabaseAdminClient(): { client: SupabaseClient<Database>; envName: string } {
  const url = resolveSupabaseUrl();
  const { key, envName } = resolveServiceRoleKey();
  const projectRef = new URL(url).hostname.split('.')[0];

  if (loggedProjectRef !== projectRef) {
    console.log(`[e2e guard] using Supabase test project ref=${projectRef}`);
    loggedProjectRef = projectRef;
  }

  const client = createClient<Database>(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  return { client, envName };
}

async function seedProductionTemplateForDrawerTest(client: SupabaseClient<Database>, estimateType: string) {
  const timestamp = Date.now();
  const entropy = randomUUID().slice(0, 8);
  const templateName = `E2E Drawer Template ${timestamp}-${entropy}`;

  const unitLookup = await client
    .from('production_units')
    .select('code')
    .eq('active', true)
    .limit(1)
    .maybeSingle();

  if (unitLookup.error) {
    throw new Error(`Failed to resolve production unit for template seeding: ${unitLookup.error.message}`);
  }

  const productionUnit = unitLookup.data?.code;
  if (!productionUnit) {
    throw new Error('No active production unit found for deterministic template seeding.');
  }

  const nowIso = new Date().toISOString();
  const templateInsert = await client
    .from('production_templates')
    .insert({
      name: templateName,
      category: 'E2E Test Category',
      estimate_type: estimateType,
      crew_size: 1,
      production_quantity: 1,
      production_unit: productionUnit,
      estimated_labor_hours: 0.5,
      setup_time_minutes: 0,
      cleanup_time_minutes: 0,
      difficulty: 1,
      waste_factor_percent: 0,
      material_yield: 1,
      weather_sensitive: false,
      work_environment: 'Outdoor',
      active: true,
      status: 'Active',
      favorite: false,
      production_review_status: 'approved',
      production_reviewed_at: nowIso,
      updated_at: nowIso,
    })
    .select('id,name')
    .single();

  if (templateInsert.error) {
    throw new Error(`Failed to seed production template: ${templateInsert.error.message}`);
  }

  if (!templateInsert.data?.id) {
    throw new Error('Production template seeding did not return an id.');
  }

  return {
    templateId: templateInsert.data.id,
    templateName: templateInsert.data.name,
  };
}

export async function seedProductForProductionDrawerTest(): Promise<SeededProduct> {
  const timestamp = Date.now();
  const entropy = randomUUID().slice(0, 8);
  const productName = `E2E Production Test Product ${timestamp}-${entropy}`;
  const itemCode = `GEN-${String(timestamp % 1_000_000).padStart(6, '0')}`;
  const estimateType = 'Residential Landscape';
  const unit = 'each';

  const description = `Seeded for production drawer test ${TEST_NOTE_MARKER}:${timestamp}`;

  const payload = {
    item_code: itemCode,
    estimate_type: estimateType,
    service: productName,
    description,
    specification: 'Test Spec',
    unit,
    unit_price: 25,
    material_cost_per_unit: 10,
    labor_hours_per_unit: 0.5,
    labor_rate: 45,
    equipment_cost_per_unit: 0,
    active: true,
    is_active: true,
    favorite: false,
    pricing_status: 'Active',
    pricing_reviewed_at: new Date().toISOString(),
    manufacturer: 'E2E Manufacturer',
    supplier: 'E2E Supplier',
  };

  const { client, envName } = createSupabaseAdminClient();

  try {
    const seededTemplate = await seedProductionTemplateForDrawerTest(client, estimateType);

    const { data, error } = await client
      .from('estimate_labor_unit_defaults')
      .insert(payload)
      .select('id,item_code,service,estimate_type,unit')
      .single();

    if (error) {
      throw error;
    }

    if (!data?.id) {
      throw new Error('Supabase did not return seeded product id.');
    }

    return {
      id: data.id,
      itemCode: data.item_code,
      productName: data.service,
      estimateType: data.estimate_type,
      unit: data.unit,
      serviceRoleEnvName: envName,
      seededTemplateId: seededTemplate.templateId,
      seededTemplateName: seededTemplate.templateName,
    };
  } catch (error: unknown) {
    throw new Error(`Failed to seed e2e product: ${formatErrorChain(error)}`);
  }
}

export async function cleanupSeededProduct(product: SeededProduct): Promise<ProductCleanupResult> {
  const { client } = createSupabaseAdminClient();

  try {
    const { data: existing, error: fetchError } = await client
      .from('estimate_labor_unit_defaults')
      .select('id,item_code,service,estimate_type,unit,description')
      .eq('id', product.id)
      .maybeSingle();

    if (fetchError) {
      throw new Error(`Failed to verify seeded product before cleanup: ${fetchError.message}`);
    }

    if (!existing) {
      return { deleted: false, productId: product.id };
    }

    const isExpectedSeedRecord =
      existing.item_code === product.itemCode &&
      existing.service === product.productName &&
      existing.estimate_type === product.estimateType &&
      existing.unit === product.unit &&
      String(existing.description ?? '').includes(TEST_NOTE_MARKER);

    if (!isExpectedSeedRecord) {
      throw new Error(
        `Cleanup safeguard blocked delete for product ${product.id}; record no longer matches seeded test marker.`
      );
    }

    const { error: deleteError } = await client
      .from('estimate_labor_unit_defaults')
      .delete()
      .eq('id', product.id)
      .eq('item_code', product.itemCode)
      .eq('service', product.productName)
      .eq('estimate_type', product.estimateType)
      .eq('unit', product.unit)
      .eq('description', String(existing.description));

    if (deleteError) {
      throw new Error(`Failed to cleanup seeded product ${product.id}: ${deleteError.message}`);
    }

    if (product.seededTemplateId) {
      const { error: templateDeleteError } = await client
        .from('production_templates')
        .delete()
        .eq('id', product.seededTemplateId)
        .eq('name', product.seededTemplateName);

      if (templateDeleteError) {
        throw new Error(`Failed to cleanup seeded production template ${product.seededTemplateId}: ${templateDeleteError.message}`);
      }
    }

    return { deleted: true, productId: product.id };
  } catch (error: unknown) {
    throw new Error(`Cleanup failed: ${formatErrorChain(error)}`);
  }
}

export async function getProductionAssignmentSnapshotForProduct(productId: string): Promise<ProductionAssignmentSnapshot | null> {
  const { client } = createSupabaseAdminClient();

  const { data, error } = await client
    .from('pricing_library_production_assignments')
    .select('pricing_library_item_id,profile_mode,production_template_id')
    .eq('pricing_library_item_id', productId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read production assignment snapshot for ${productId}: ${error.message}`);
  }

  if (!data) return null;

  return {
    pricingLibraryItemId: data.pricing_library_item_id,
    profileMode: data.profile_mode,
    productionTemplateId: data.production_template_id,
  };
}
