import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PRODUCTION_PROJECT_REF = 'seotisgafytmjdddxvrj';
const REQUIRED_E2E_URL_ENV = 'E2E_SUPABASE_URL';
const REQUIRED_E2E_SERVICE_ROLE_ENV = 'E2E_SUPABASE_SERVICE_ROLE_KEY';

let cachedDotEnvLocal: Record<string, string> | null = null;

export type SeededComparisonFixture = {
  sourceAId: string;
  sourceAName: string;
  versionAId: string;
  versionAName: string;
  templateAId: string;
  templateAName: string;
  sourceBId: string;
  sourceBName: string;
  versionBId: string;
  versionBName: string;
  templateBId: string;
  templateBName: string;
  marker: string;
};

export type TemplateProvenance = {
  id: string;
  name: string;
  source_id: string | null;
  source_version_id: string | null;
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

function resolveServiceRoleKey(): string {
  const e2eServiceRole = getEnvValue(REQUIRED_E2E_SERVICE_ROLE_ENV);
  if (e2eServiceRole) return e2eServiceRole;

  throw new Error(`Missing required E2E service-role credential. Set ${REQUIRED_E2E_SERVICE_ROLE_ENV} for Playwright seeding.`);
}

function createSupabaseAdminClient() {
  return createClient(resolveSupabaseUrl(), resolveServiceRoleKey(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export async function seedProductionComparisonFixture(): Promise<SeededComparisonFixture> {
  const client = createSupabaseAdminClient();
  const marker = `E2E_SOURCE_COMPARE_${Date.now()}`;

  const sourceAName = `E2E Compare Source A ${marker}`;
  const sourceBName = `E2E Compare Source B ${marker}`;
  const versionAName = `E2E Version A ${marker}`;
  const versionBName = `E2E Version B ${marker}`;
  const templateAName = `E2E Compare Template A ${marker}`;
  const templateBName = `E2E Compare Template B ${marker}`;

  const sourceInsert = await client
    .from('production_data_sources')
    .insert([
      {
        source_name: sourceAName,
        source_type: 'vendor',
        is_internal: false,
        active: true,
        description: marker,
      },
      {
        source_name: sourceBName,
        source_type: 'vendor',
        is_internal: false,
        active: true,
        description: marker,
      },
    ])
    .select('id,source_name')
    .order('source_name', { ascending: true });

  if (sourceInsert.error || !sourceInsert.data || sourceInsert.data.length !== 2) {
    throw new Error(`Failed to seed comparison sources: ${sourceInsert.error?.message || 'unexpected source insert result'}`);
  }

  const sourceA = sourceInsert.data.find((entry) => entry.source_name === sourceAName);
  const sourceB = sourceInsert.data.find((entry) => entry.source_name === sourceBName);
  if (!sourceA || !sourceB) {
    throw new Error('Failed to map seeded source rows.');
  }

  const versionInsert = await client
    .from('production_source_versions')
    .insert([
      {
        source_id: sourceA.id,
        version_name: versionAName,
        active: true,
        effective_date: new Date().toISOString().slice(0, 10),
        external_version_reference: marker,
      },
      {
        source_id: sourceB.id,
        version_name: versionBName,
        active: true,
        effective_date: new Date().toISOString().slice(0, 10),
        external_version_reference: marker,
      },
    ])
    .select('id,source_id,version_name');

  if (versionInsert.error || !versionInsert.data || versionInsert.data.length !== 2) {
    throw new Error(`Failed to seed comparison versions: ${versionInsert.error?.message || 'unexpected version insert result'}`);
  }

  const versionA = versionInsert.data.find((entry) => entry.source_id === sourceA.id);
  const versionB = versionInsert.data.find((entry) => entry.source_id === sourceB.id);
  if (!versionA || !versionB) {
    throw new Error('Failed to map seeded version rows.');
  }

  const templateInsert = await client
    .from('production_templates')
    .insert([
      {
        estimate_type: 'Residential Landscape',
        name: templateAName,
        category: 'E2E Compare',
        production_unit: 'each',
        production_quantity: 10,
        estimated_labor_hours: 2,
        crew_size: 2,
        difficulty: 1.2,
        season: 'Spring',
        notes: `Template A ${marker}`,
        source_id: sourceA.id,
        source_version_id: versionA.id,
      },
      {
        estimate_type: 'Residential Landscape',
        name: templateBName,
        category: 'E2E Compare',
        production_unit: 'each',
        production_quantity: 8,
        estimated_labor_hours: 4,
        crew_size: 2,
        difficulty: 1.6,
        season: 'Winter',
        notes: `Template B ${marker}`,
        source_id: sourceB.id,
        source_version_id: versionB.id,
      },
    ])
    .select('id,name,source_id');

  if (templateInsert.error || !templateInsert.data || templateInsert.data.length !== 2) {
    throw new Error(`Failed to seed comparison templates: ${templateInsert.error?.message || 'unexpected template insert result'}`);
  }

  const templateA = templateInsert.data.find((entry) => entry.source_id === sourceA.id);
  const templateB = templateInsert.data.find((entry) => entry.source_id === sourceB.id);
  if (!templateA || !templateB) {
    throw new Error('Failed to map seeded template rows.');
  }

  const equipmentInsert = await client
    .from('production_template_equipment')
    .insert([
      {
        template_id: templateA.id,
        role: 'primary',
        equipment_name: `A-Mower ${marker}`,
        equipment_hours: 1.5,
        equipment_quantity: 1,
        sort_order: 1,
      },
      {
        template_id: templateB.id,
        role: 'primary',
        equipment_name: `B-Blower ${marker}`,
        equipment_hours: 2.25,
        equipment_quantity: 2,
        sort_order: 1,
      },
    ]);

  if (equipmentInsert.error) {
    throw new Error(`Failed to seed comparison equipment: ${equipmentInsert.error.message}`);
  }

  return {
    sourceAId: sourceA.id,
    sourceAName,
    versionAId: versionA.id,
    versionAName,
    templateAId: templateA.id,
    templateAName,
    sourceBId: sourceB.id,
    sourceBName,
    versionBId: versionB.id,
    versionBName,
    templateBId: templateB.id,
    templateBName,
    marker,
  };
}

export async function resolveDefaultTjSourceVersion(): Promise<{ sourceId: string; versionId: string }> {
  const client = createSupabaseAdminClient();

  const sourceResult = await client
    .from('production_data_sources')
    .select('id,source_name,source_type,is_internal,active')
    .order('updated_at', { ascending: false });

  if (sourceResult.error || !sourceResult.data?.length) {
    throw new Error(`Failed to resolve default source: ${sourceResult.error?.message || 'no sources found'}`);
  }

  const source = sourceResult.data.find((entry) => entry.source_name === 'T&J Company Standard')
    || sourceResult.data.find((entry) => entry.source_type === 'tj_internal' && entry.is_internal && entry.active)
    || sourceResult.data.find((entry) => entry.active)
    || sourceResult.data[0];

  const versionResult = await client
    .from('production_source_versions')
    .select('id,source_id,version_name,active')
    .eq('source_id', source.id)
    .order('updated_at', { ascending: false });

  if (versionResult.error || !versionResult.data?.length) {
    throw new Error(`Failed to resolve default source version: ${versionResult.error?.message || 'no versions found'}`);
  }

  const version = versionResult.data.find((entry) => entry.version_name === 'Current Company Standard')
    || versionResult.data.find((entry) => entry.active)
    || versionResult.data[0];

  return { sourceId: source.id, versionId: version.id };
}

export async function findMostRecentCopiedTemplate(prefix: string): Promise<TemplateProvenance | null> {
  const client = createSupabaseAdminClient();

  const result = await client
    .from('production_templates')
    .select('id,name,source_id,source_version_id')
    .ilike('name', `${prefix}%`)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (result.error) {
    throw new Error(`Failed to query copied template: ${result.error.message}`);
  }

  return result.data;
}

export async function getTemplateProvenance(templateId: string): Promise<TemplateProvenance | null> {
  const client = createSupabaseAdminClient();

  const result = await client
    .from('production_templates')
    .select('id,name,source_id,source_version_id')
    .eq('id', templateId)
    .maybeSingle();

  if (result.error) {
    throw new Error(`Failed to query template provenance: ${result.error.message}`);
  }

  return result.data;
}

export async function hasComparisonHistoryForTemplates(templateAId: string, templateBId: string): Promise<boolean> {
  const client = createSupabaseAdminClient();

  const result = await client
    .from('production_source_comparison_history')
    .select('id', { count: 'exact', head: true })
    .or(`and(template_a_id.eq.${templateAId},template_b_id.eq.${templateBId}),and(template_a_id.eq.${templateBId},template_b_id.eq.${templateAId})`);

  if (result.error) {
    throw new Error(`Failed to query comparison history: ${result.error.message}`);
  }

  return Number(result.count || 0) > 0;
}

export async function cleanupProductionComparisonFixture(fixture: SeededComparisonFixture): Promise<void> {
  const client = createSupabaseAdminClient();

  await client
    .from('production_source_comparison_history')
    .delete()
    .or(`template_a_id.eq.${fixture.templateAId},template_b_id.eq.${fixture.templateAId},template_a_id.eq.${fixture.templateBId},template_b_id.eq.${fixture.templateBId}`);

  await client
    .from('production_template_equipment')
    .delete()
    .in('template_id', [fixture.templateAId, fixture.templateBId]);

  await client
    .from('production_templates')
    .delete()
    .in('id', [fixture.templateAId, fixture.templateBId]);

  await client
    .from('production_source_versions')
    .delete()
    .in('id', [fixture.versionAId, fixture.versionBId]);

  await client
    .from('production_data_sources')
    .delete()
    .in('id', [fixture.sourceAId, fixture.sourceBId]);
}
