import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const PRODUCTION_PROJECT_REF = 'seotisgafytmjdddxvrj';
const REQUIRED_E2E_URL_ENV = 'E2E_SUPABASE_URL';
const REQUIRED_E2E_SERVICE_ROLE_ENV = 'E2E_SUPABASE_SERVICE_ROLE_KEY';
const TEST_MARKER = 'E2E_ESTIMATE_WORKSPACE_SEED';

let cachedDotEnvLocal: Record<string, string> | null = null;

export type SeededWorkspaceItem = {
  estimateId: string;
  estimateItemId: string;
  id: string;
  itemCode: string;
  service: string;
  estimateType: string;
  unit: string;
  productionTemplateId: string;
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

export async function seedEstimateWorkspaceItem(): Promise<SeededWorkspaceItem> {
  const client = createSupabaseAdminClient();
  const timestamp = Date.now();
  const entropy = randomUUID().slice(0, 8);
  const service = `E2E Workspace Item ${timestamp}-${entropy}`;
  const itemCode = `GEN-${String(timestamp % 1_000_000).padStart(6, '0')}`;
  const estimateType = 'Residential Landscape';
  const unit = 'each';

  const unitResult = await client.from('production_units').select('code').eq('active', true).limit(1).maybeSingle();
  if (unitResult.error || !unitResult.data?.code) {
    throw new Error(`Failed to resolve production unit code: ${unitResult.error?.message || 'none found'}`);
  }

  const templateInsert = await client
    .from('production_templates')
    .insert({
      estimate_type: estimateType,
      name: `E2E Workspace Template ${timestamp}`,
      category: 'E2E Workspace',
      production_unit: unitResult.data.code,
      production_quantity: 12,
      estimated_labor_hours: 3,
      crew_size: 2,
      setup_time_minutes: 15,
      cleanup_time_minutes: 10,
      difficulty: 1.2,
      notes: `${TEST_MARKER}:${timestamp}`,
    })
    .select('id')
    .single();

  if (templateInsert.error || !templateInsert.data?.id) {
    throw new Error(`Failed to seed production template: ${templateInsert.error?.message || 'missing template id'}`);
  }

  const productionTemplateId = templateInsert.data.id;

  const itemInsert = await client
    .from('estimate_labor_unit_defaults')
    .insert({
      item_code: itemCode,
      estimate_type: estimateType,
      service,
      description: `${TEST_MARKER}:${timestamp}`,
      specification: 'E2E Workspace Spec',
      unit,
      material_cost_per_unit: 12,
      labor_hours_per_unit: 0.5,
      labor_rate: 45,
      equipment_cost_per_unit: 8,
      unit_price: 42,
      supplier: 'E2E Supplier',
      manufacturer: 'E2E Manufacturer',
      active: true,
      is_active: true,
      pricing_status: 'Active',
      pricing_reviewed_at: new Date().toISOString(),
      favorite: false,
      usage_count: 0,
    })
    .select('id,item_code,service,estimate_type,unit')
    .single();

  if (itemInsert.error || !itemInsert.data?.id) {
    throw new Error(`Failed to seed workspace item: ${itemInsert.error?.message || 'missing item id'}`);
  }

  const assignmentUpsert = await client
    .from('pricing_library_production_assignments')
    .upsert({
      pricing_library_item_id: itemInsert.data.id,
      profile_mode: 'template',
      production_template_id: productionTemplateId,
      updated_at: new Date().toISOString(),
    });

  if (assignmentUpsert.error) {
    throw new Error(`Failed to seed template assignment: ${assignmentUpsert.error.message}`);
  }

  const customerResult = await client
    .from('customers')
    .select('id')
    .limit(1)
    .single();

  if (customerResult.error || !customerResult.data?.id) {
    throw new Error(`Failed to resolve customer for workspace fixture: ${customerResult.error?.message || 'missing customer id'}`);
  }

  const estimateInsert = await client
    .from('estimates')
    .insert({
      customer_id: customerResult.data.id,
      estimate_name: `E2E Workspace Estimate ${timestamp}`,
      project_name: `E2E Workspace Estimate ${timestamp}`,
      estimate_type: estimateType,
      project_type: estimateType,
      status: 'Draft',
      tax_percent: 0,
      overhead_percent: 10,
      profit_percent: 20,
    })
    .select('id')
    .single();

  if (estimateInsert.error || !estimateInsert.data?.id) {
    throw new Error(`Failed to create workspace estimate fixture: ${estimateInsert.error?.message || 'missing estimate id'}`);
  }

  const estimateId = estimateInsert.data.id;

  const estimateItemInsert = await client
    .from('estimate_items')
    .insert({
      estimate_id: estimateId,
      sort_order: 0,
      category: service,
      description: `${service} line`,
      quantity: 2,
      unit,
      material_cost: 12,
      labor_hours: 0.5,
      labor_rate: 45,
      equipment_cost: 8,
      unit_price: 42,
      pricing_library_item_id: itemInsert.data.id,
      production_profile_mode: 'template',
      production_template_id: productionTemplateId,
      production_template_name_snapshot: `E2E Workspace Template ${timestamp}`,
      production_quantity: 12,
      production_unit: unitResult.data.code,
      production_days: 1,
      production_required_crews: 2,
      production_setup_time_minutes: 15,
      production_cleanup_time_minutes: 10,
      production_estimated_labor_hours: 3,
      production_labor_hours_per_unit: 0.25,
      production_equipment_hours: 1.5,
      production_equipment_quantity: 1,
      production_primary_equipment: 'E2E Mower',
      production_secondary_equipment: 'E2E Blower',
      production_waste_factor_percent: 5,
      production_material_yield: 1,
      production_packaging_unit: null,
      production_season: 'Spring',
      production_weather_sensitive: false,
      production_work_environment: 'Outdoor',
      production_notes: `${TEST_MARKER}:${timestamp}`,
      line_total: 84,
    })
    .select('id')
    .single();

  if (estimateItemInsert.error || !estimateItemInsert.data?.id) {
    throw new Error(`Failed to create workspace estimate item fixture: ${estimateItemInsert.error?.message || 'missing estimate item id'}`);
  }

  return {
    estimateId,
    estimateItemId: estimateItemInsert.data.id,
    id: itemInsert.data.id,
    itemCode: itemInsert.data.item_code,
    service: itemInsert.data.service,
    estimateType: itemInsert.data.estimate_type,
    unit: itemInsert.data.unit,
    productionTemplateId,
  };
}

export async function cleanupEstimateWorkspaceItem(seed: SeededWorkspaceItem): Promise<void> {
  const client = createSupabaseAdminClient();

  await client
    .from('estimate_items')
    .delete()
    .eq('estimate_id', seed.estimateId);

  await client
    .from('estimates')
    .delete()
    .eq('id', seed.estimateId);

  await client
    .from('pricing_library_production_assignments')
    .delete()
    .eq('pricing_library_item_id', seed.id);

  await client
    .from('estimate_labor_unit_defaults')
    .delete()
    .eq('id', seed.id)
    .eq('item_code', seed.itemCode)
    .eq('service', seed.service)
    .eq('estimate_type', seed.estimateType)
    .eq('unit', seed.unit);

  await client
    .from('production_template_equipment')
    .delete()
    .eq('template_id', seed.productionTemplateId);

  await client
    .from('production_templates')
    .delete()
    .eq('id', seed.productionTemplateId);
}
