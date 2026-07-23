# Pricing Library Architecture Map

## Purpose
Reference architecture for the LandscapeOS Pricing Library, including component hierarchy, data flow, state ownership, RPC usage, database dependencies, and import/search/taxonomy flows.

## Component Hierarchy
- Route shell:
  - src/app/estimates/pricing-library/page.tsx
- Extracted UI components:
  - src/components/estimates/pricing-library/filter-chips.tsx
  - src/components/estimates/pricing-library/results-toolbar.tsx
- Modal/editor components:
  - src/components/estimates/pricing-library-import-modal.tsx
  - src/components/estimates/pricing-library/production-drawer.tsx
  - src/components/estimates/pricing-library/use-production-editor.ts
  - src/components/estimates/pricing-library/production-editor-state.ts
  - Remaining inline in page: group editor modal, merge preview modal, item variation modal

## State Ownership
- Page-level state (current):
  - Filter/query state: status/search/enterpriseFilters/productionFilter
  - Data state: items, taxonomy rows, assignments, production metadata maps
  - View state: pagination, selection, open modals, edit drafts, bulk action drafts
- Shared hooks:
  - src/hooks/use-debounced-value.ts
    - Debounces search input to control RPC frequency.
  - src/components/estimates/pricing-library/use-production-editor.ts
    - Owns production drawer draft state, save flows, and unsaved-change detection.

## Data Flow
1. Initial load
- page.tsx loads settings and taxonomy tables.
- page.tsx loads production metadata via:
  - src/lib/pricing-library-production-metadata.ts

2. Search path
- page.tsx search effect calls:
  - src/lib/pricing-library.ts -> searchPricingLibraryEnterprise(...)
- Result rows map into UI rows via mapEnterpriseRowToPricingRow in page.
- UI derives grouped rows, duplicate groups, and visible rows via memoized selectors.

3. Import path
- Import modal confirms via API endpoints:
  - /api/pricing-library/import/dry-run
  - /api/pricing-library/import/confirm
- onImportComplete triggers page refresh function:
  - increments importRefreshTick (re-run search)
  - refreshes production metadata bundle

4. Taxonomy filter path
- Category options built via:
  - src/lib/pricing-category-options.ts
- Child filter hierarchy validated via:
  - src/lib/pricing-filter-hierarchy.ts

## RPC and API Usage
- Search:
  - public.search_pricing_library_enterprise
- Production metadata:
  - public.production_library_dashboard_summary
- Production assignment mutations:
  - public.assign_pricing_item_production_template
  - public.assign_pricing_item_custom_production_profile
- CRUD table updates (direct):
  - public.estimate_labor_unit_defaults
  - public.pricing_library_production_assignments

## Database Tables Involved
- Core pricing:
  - public.estimate_labor_unit_defaults
- Taxonomy hierarchy:
  - public.pricing_taxonomy_categories
  - public.pricing_taxonomy_subcategories
  - public.pricing_taxonomy_item_groups
  - public.pricing_taxonomy_item_group_assignments
- Production metadata:
  - public.production_templates
  - public.production_template_equipment
  - public.production_template_usage_counts
  - public.pricing_library_production_assignments
  - public.pricing_library_custom_production_profiles
- Settings:
  - public.company_settings

## Shared Utilities
- src/lib/pricing-library.ts
  - Search abstraction and sorting helpers.
- src/lib/pricing-library-production-metadata.ts
  - Consolidated production metadata loader.
- src/lib/pricing-category-options.ts
  - Category option generation with scoped labels.
- src/lib/pricing-filter-hierarchy.ts
  - Parent-child filter sanitization.
- src/lib/production-provenance.ts
  - Provenance lookup + display shaping.
- src/components/estimates/pricing-library/production-editor-state.ts
  - Canonical draft construction, assignment-mode normalization, and dirty-state comparison.

## Search Flow
1. Search input updates searchInput.
2. useDebouncedValue produces debouncedSearchTerm.
3. Search effect triggers with filters/pagination/importRefreshTick.
4. searchPricingLibraryEnterprise executes RPC with estimateType fixed to null (master catalog view).
5. Page maps rows, updates items and total count.
6. Fallback count mode marks countUnavailable when total_count unavailable.

## Import Flow
1. User opens import modal and uploads workbook.
2. Dry-run endpoint returns validation/duplicate outcomes.
3. Confirm endpoint applies batch insert/update logic.
4. onImportComplete notifies page.
5. Page refreshes both search results and production metadata.

## Taxonomy Flow
1. Taxonomy tables load on initial page load.
2. Category options filtered by archive state (no visible estimate-type UI gate).
3. Subcategory and item-group options derive from selected parents.
4. sanitizeFilterHierarchy clears invalid child selections when parent set changes.

## Confirmed Production Drawer Root Cause
- Root cause was a save race in the extracted drawer editor: users could change mode/form state while a previous save was still busy.
- The in-flight save refresh could then overwrite pending custom-mode edits before the next save, causing reopen hydration to reflect template mode.
- Fix: lock production mode toggles and form controls while busy, and persist custom-profile saves from the latest draft reference.

## Architecture Notes
- Current architecture is stable and behavior-preserving.
- Production drawer/editor extraction is complete and now routed through dedicated component/hook/state helper files.
- Division tab row and visible Estimate Type filter were removed by design; the master catalog now opens without a hidden estimate-type restriction.
- Remaining debt: page.tsx still owns broad modal orchestration and grouped table action flows.
- Stabilization status: focused production-drawer chromium save/close/reopen flow is now passing.
