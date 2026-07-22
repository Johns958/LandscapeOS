import { companyProposalDefaults } from "@/lib/company-proposal-settings";
import { supabase } from "@/lib/supabase";

export type CompanyProfile = {
  company_name: string;
  street_address: string;
  city: string;
  state: string;
  zip_code: string;
  phone: string;
  email: string;
  website: string;
  logo_data_url: string | null;
  primary_brand_color: string;
  secondary_brand_color: string;
  default_proposal_notes: string;
  default_terms_and_conditions: string;
  default_warranty: string;
  payment_terms: string;
  pricing_require_unique_description_specification: boolean;
};

export const defaultCompanyProfile: CompanyProfile = {
  company_name: companyProposalDefaults.company_name,
  street_address: companyProposalDefaults.street_address,
  city: companyProposalDefaults.city,
  state: companyProposalDefaults.state,
  zip_code: companyProposalDefaults.zip_code,
  phone: companyProposalDefaults.phone,
  email: companyProposalDefaults.email,
  website: companyProposalDefaults.website,
  logo_data_url: companyProposalDefaults.logo_data_url,
  primary_brand_color: companyProposalDefaults.primary_brand_color,
  secondary_brand_color: companyProposalDefaults.secondary_brand_color,
  default_proposal_notes: companyProposalDefaults.default_proposal_notes,
  default_terms_and_conditions: companyProposalDefaults.default_terms_and_conditions,
  default_warranty: companyProposalDefaults.default_warranty,
  payment_terms: companyProposalDefaults.payment_terms,
  pricing_require_unique_description_specification: false,
};

type CompanyProfileRow = Partial<CompanyProfile> & { id?: number; pricing_require_unique_description_specification?: boolean };

export function normalizeCompanyProfile(row?: CompanyProfileRow | null): CompanyProfile {
  return {
    company_name: String(row?.company_name || defaultCompanyProfile.company_name),
    street_address: String(row?.street_address || defaultCompanyProfile.street_address),
    city: String(row?.city || defaultCompanyProfile.city),
    state: String(row?.state || defaultCompanyProfile.state),
    zip_code: String(row?.zip_code || defaultCompanyProfile.zip_code),
    phone: String(row?.phone || defaultCompanyProfile.phone),
    email: String(row?.email || defaultCompanyProfile.email),
    website: String(row?.website || defaultCompanyProfile.website),
    logo_data_url: row?.logo_data_url || defaultCompanyProfile.logo_data_url,
    primary_brand_color: String(row?.primary_brand_color || defaultCompanyProfile.primary_brand_color),
    secondary_brand_color: String(row?.secondary_brand_color || defaultCompanyProfile.secondary_brand_color),
    default_proposal_notes: String(row?.default_proposal_notes || defaultCompanyProfile.default_proposal_notes),
    default_terms_and_conditions: String(row?.default_terms_and_conditions || defaultCompanyProfile.default_terms_and_conditions),
    default_warranty: String(row?.default_warranty || defaultCompanyProfile.default_warranty),
    payment_terms: String(row?.payment_terms || defaultCompanyProfile.payment_terms),
    pricing_require_unique_description_specification: typeof row?.pricing_require_unique_description_specification === "boolean"
      ? row.pricing_require_unique_description_specification
      : defaultCompanyProfile.pricing_require_unique_description_specification,
  };
}

export function formatCompanyAddressLines(profile: CompanyProfile) {
  const lines = [profile.street_address.trim(), [profile.city, profile.state, profile.zip_code].filter(Boolean).join(", ")];
  return lines.map((line) => line.trim()).filter(Boolean);
}

export async function loadCompanyProfile() {
  const { data, error } = await supabase
    .from("company_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error || !data) {
    return {
      data: defaultCompanyProfile,
      error: error || null,
    };
  }

  return {
    data: normalizeCompanyProfile(data as CompanyProfileRow),
    error: null,
  };
}

export async function saveCompanyProfile(profile: CompanyProfile) {
  const { error } = await supabase
    .from("company_settings")
    .upsert({ id: 1, ...profile }, { onConflict: "id" });

  return { error };
}
