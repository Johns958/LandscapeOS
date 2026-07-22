export const companyProposalDefaults = {
  company_name: "T&J Landscape Services Inc.",
  street_address: "",
  city: "",
  state: "",
  zip_code: "",
  phone: "",
  email: "",
  website: "",
  logo_data_url: null as string | null,
  logo_path: "/branding/tj-landscape-logo.png",
  primary_brand_color: "#1f4d34",
  secondary_brand_color: "#c96d22",
  default_proposal_notes: "Pricing is based on the current estimate scope and field conditions at the time of proposal. Any scope changes or unforeseen site conditions may require a revised proposal.",
  default_terms_and_conditions: [
    "Payment terms: Net 30 unless otherwise stated in writing.",
    "Proposal expiration: This proposal expires 30 days from the estimate date unless stated otherwise.",
    "Utility locate: Underground utilities must be located and marked before excavation or installation work begins.",
    "Change orders: Scope changes requested after approval must be documented and may affect price, schedule, and material requirements.",
  ].join("\n\n"),
  default_warranty: "Workmanship warranty applies only to installed labor and excludes misuse, weather events, manufacturer defects, and materials supplied by others.",
  payment_terms: "Net 30 unless otherwise stated in writing.",
} as const;

