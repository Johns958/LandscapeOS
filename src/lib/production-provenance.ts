import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";

const DEFAULT_SOURCE_NAME = "T&J Company Standard";
const DEFAULT_VERSION_NAME = "Current Company Standard";

type ProductionSourceRow = Pick<
  Database["public"]["Tables"]["production_data_sources"]["Row"],
  "id" | "source_name" | "source_type" | "is_internal" | "active"
>;

type ProductionSourceVersionRow = Pick<
  Database["public"]["Tables"]["production_source_versions"]["Row"],
  "id" | "source_id" | "version_name" | "active"
>;

type ProvenanceCarrier = {
  source_id: string | null;
  source_version_id: string | null;
  source_reference: string | null;
};

type SourceSummary = {
  id: string;
  source_name: string;
  source_type: string;
  is_internal: boolean;
  active: boolean;
};

type VersionSummary = {
  id: string;
  source_id: string;
  version_name: string;
  active: boolean;
};

export type ProductionProvenanceLookup = {
  sourcesById: Record<string, SourceSummary>;
  versionsById: Record<string, VersionSummary>;
  defaultSourceId: string | null;
  defaultVersionId: string | null;
  defaultSourceName: string;
  defaultVersionName: string;
};

export type ProductionProvenanceDisplay = {
  sourceName: string;
  versionName: string;
  reference: string | null;
};

function normalizeText(value: string | null | undefined): string {
  return String(value || "").trim().toLowerCase();
}

function toSourceSummary(row: ProductionSourceRow): SourceSummary {
  return {
    id: row.id,
    source_name: row.source_name,
    source_type: row.source_type,
    is_internal: Boolean(row.is_internal),
    active: Boolean(row.active),
  };
}

function toVersionSummary(row: ProductionSourceVersionRow): VersionSummary {
  return {
    id: row.id,
    source_id: row.source_id,
    version_name: row.version_name,
    active: Boolean(row.active),
  };
}

function pickDefaultSource(sources: SourceSummary[]): SourceSummary | null {
  const exact = sources.find((source) => normalizeText(source.source_name) === normalizeText(DEFAULT_SOURCE_NAME));
  if (exact) return exact;

  const internal = sources.find((source) => source.source_type === "tj_internal" && source.is_internal && source.active);
  if (internal) return internal;

  return sources.find((source) => source.active) || sources[0] || null;
}

function pickDefaultVersion(versions: VersionSummary[], sourceId: string | null): VersionSummary | null {
  const scoped = sourceId ? versions.filter((version) => version.source_id === sourceId) : versions;
  if (scoped.length === 0) return null;

  const exact = scoped.find((version) => normalizeText(version.version_name) === normalizeText(DEFAULT_VERSION_NAME));
  if (exact) return exact;

  return scoped.find((version) => version.active) || scoped[0] || null;
}

export function buildProductionProvenanceLookup(
  sourceRows: ProductionSourceRow[],
  versionRows: ProductionSourceVersionRow[],
): ProductionProvenanceLookup {
  const sources = sourceRows.map(toSourceSummary);
  const versions = versionRows.map(toVersionSummary);

  const defaultSource = pickDefaultSource(sources);
  const defaultVersion = pickDefaultVersion(versions, defaultSource?.id || null);

  const sourcesById: Record<string, SourceSummary> = {};
  const versionsById: Record<string, VersionSummary> = {};

  for (const source of sources) {
    sourcesById[source.id] = source;
  }

  for (const version of versions) {
    versionsById[version.id] = version;
  }

  return {
    sourcesById,
    versionsById,
    defaultSourceId: defaultSource?.id || null,
    defaultVersionId: defaultVersion?.id || null,
    defaultSourceName: defaultSource?.source_name || DEFAULT_SOURCE_NAME,
    defaultVersionName: defaultVersion?.version_name || DEFAULT_VERSION_NAME,
  };
}

export function getDefaultProductionProvenance(lookup: ProductionProvenanceLookup) {
  return {
    sourceId: lookup.defaultSourceId,
    sourceVersionId: lookup.defaultVersionId,
    sourceName: lookup.defaultSourceName,
    versionName: lookup.defaultVersionName,
  };
}

export function toProductionProvenanceDisplay(
  carrier: ProvenanceCarrier,
  lookup: ProductionProvenanceLookup,
): ProductionProvenanceDisplay {
  const source = carrier.source_id ? lookup.sourcesById[carrier.source_id] : null;
  const version = carrier.source_version_id ? lookup.versionsById[carrier.source_version_id] : null;
  const sourceName = source?.source_name || lookup.defaultSourceName;
  const versionName = version?.version_name || lookup.defaultVersionName;
  const reference = carrier.source_reference ? carrier.source_reference.trim() || null : null;

  return {
    sourceName,
    versionName,
    reference,
  };
}

export async function loadProductionProvenanceLookup(
  client: SupabaseClient<Database>,
): Promise<ProductionProvenanceLookup> {
  const [sourcesResult, versionsResult] = await Promise.all([
    client
      .from("production_data_sources")
      .select("id, source_name, source_type, is_internal, active")
      .order("active", { ascending: false })
      .order("source_name", { ascending: true }),
    client
      .from("production_source_versions")
      .select("id, source_id, version_name, active")
      .order("active", { ascending: false })
      .order("version_name", { ascending: true }),
  ]);

  return buildProductionProvenanceLookup(
    (sourcesResult.data || []) as ProductionSourceRow[],
    (versionsResult.data || []) as ProductionSourceVersionRow[],
  );
}
