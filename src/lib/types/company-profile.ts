/**
 * Company Profile and Settings Types
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";

export interface CompanyProfile {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  // Settings columns
  pricing_require_unique_description_specification?: boolean;
}

/**
 * Company Settings - settings stored in company_settings table
 */
export interface CompanySettings {
  id: number;
  pricing_require_unique_description_specification: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Read company settings from Supabase
 */
export async function getCompanySettings(
  client: SupabaseClient<Database>,
  _companyId: string
): Promise<CompanySettings | null> {
  try {
    void _companyId;

    const { data, error } = await client
      .from("company_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (error || !data) {
      console.warn("Failed to fetch company settings:", error);
      return null;
    }

    return data as CompanySettings;
  } catch (err) {
    console.error("Error fetching company settings:", err);
    return null;
  }
}
