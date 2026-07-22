import { test, expect } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Database } from "../src/types/database.generated";

const PRODUCTION_PROJECT_REF = "seotisgafytmjdddxvrj";

function createSupabaseAdminClient(): SupabaseClient<Database> {
  const url = process.env.E2E_SUPABASE_URL;
  const key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("Missing E2E_SUPABASE_URL or E2E_SUPABASE_SERVICE_ROLE_KEY for import tests.");
  }

  const host = new URL(url).hostname;
  if (host.includes(PRODUCTION_PROJECT_REF)) {
    throw new Error("Blocked: E2E import test cannot target production project.");
  }

  return createClient<Database>(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

test.describe("pricing library excel import workflow", () => {
  test.beforeEach(async ({ browserName }) => {
    test.skip(browserName !== "chromium", "UI/API import assertions run only once in chromium.");
  });

  test("button visibility and modal opening", async ({ page }) => {
    await page.goto("/estimates/pricing-library");
    await expect(page.getByTestId("pricing-library-import-open")).toBeVisible();

    await page.getByTestId("pricing-library-import-open").click();
    await expect(page.getByRole("heading", { name: "Import Excel" })).toBeVisible();
    await expect(page.getByTestId("pricing-library-dry-run-button")).toBeVisible();
  });

  test("invalid file rejection", async ({ page }) => {
    await page.goto("/estimates/pricing-library");
    await page.getByTestId("pricing-library-import-open").click();

    const invalidFilePath = join(process.cwd(), "e2e", "fixtures", "pricing-import-invalid.txt");
    await page.getByTestId("pricing-library-import-file-input").setInputFiles(invalidFilePath);

    await expect(page.getByTestId("pricing-library-import-error")).toContainText("Only .xlsx, .xls, and .csv files are accepted.");
  });

  test("dry run does not write rows", async ({ request }) => {
    const client = createSupabaseAdminClient();
    const uniqueCode = `GEN-${String(Date.now() % 1_000_000).padStart(6, "0")}`;
    const csv = [
      "Item Code,Estimate Type,Service,Description,Specification,Unit,Unit Price,Material Cost,Labor Hours,Labor Rate,Equipment Cost,Active",
      `${uniqueCode},Residential Landscape,Dry Run Service,Dry run desc,Dry spec,each,99,10,1,40,5,true`,
    ].join("\n");

    const beforeLookup = await client
      .from("estimate_labor_unit_defaults")
      .select("id", { count: "exact", head: true })
      .eq("item_code", uniqueCode);

    expect(beforeLookup.error).toBeNull();

    const response = await request.post("/api/pricing-library/import/dry-run", {
      multipart: {
        file: {
          name: "dry-run.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(csv, "utf8"),
        },
      },
    });

    expect(response.ok()).toBeTruthy();
    const payload = await response.json();
    expect(payload.dryRun).toBeTruthy();

    const afterLookup = await client
      .from("estimate_labor_unit_defaults")
      .select("id", { count: "exact", head: true })
      .eq("item_code", uniqueCode);

    expect(afterLookup.error).toBeNull();
    expect(afterLookup.count || 0).toBe(beforeLookup.count || 0);
  });

  test("dry run duplicate handling reports skip action", async ({ request }) => {
    const client = createSupabaseAdminClient();
    const uniqueCode = `GEN-${String(Date.now() % 1_000_000).padStart(6, "0")}`;
    const duplicateService = `Duplicate Service ${uniqueCode}`;
    const duplicateDescription = `Duplicate Description ${uniqueCode}`;
    const duplicateSpecification = `Duplicate Spec ${uniqueCode}`;

    const seedInsert = await client
      .from("estimate_labor_unit_defaults")
      .insert({
        item_code: uniqueCode,
        estimate_type: "Residential Landscape",
        service: duplicateService,
        description: duplicateDescription,
        specification: duplicateSpecification,
        unit: "each",
        unit_price: 50,
        material_cost_per_unit: 10,
        labor_hours_per_unit: 1,
        labor_rate: 25,
        equipment_cost_per_unit: 5,
        active: true,
        is_active: true,
        pricing_status: "Active",
      })
      .select("id")
      .single();

    expect(seedInsert.error).toBeNull();

    const csv = [
      "Item Code,Estimate Type,Service,Description,Specification,Unit,Unit Price,Material Cost,Labor Hours,Labor Rate,Equipment Cost,Active",
      `${uniqueCode},Residential Landscape,${duplicateService},${duplicateDescription},${duplicateSpecification},each,55,11,1,25,6,true`,
    ].join("\n");

    const response = await request.post("/api/pricing-library/import/dry-run", {
      multipart: {
        file: {
          name: "duplicate.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(csv, "utf8"),
        },
        options: JSON.stringify({ duplicateStrategy: "skip", exactMatchStrategy: "skip" }),
      },
    });

    expect(response.ok()).toBeTruthy();
    const payload = await response.json();
    expect(payload.summary.duplicatesSkipped).toBeGreaterThan(0);

    await client.from("estimate_labor_unit_defaults").delete().eq("item_code", uniqueCode);
  });

  test("confirm import writes new row successfully", async ({ request }) => {
    const client = createSupabaseAdminClient();
    const uniqueCode = `GEN-${String((Date.now() + 1111) % 1_000_000).padStart(6, "0")}`;

    const csv = [
      "Item Code,Estimate Type,Service,Description,Specification,Unit,Unit Price,Material Cost,Labor Hours,Labor Rate,Equipment Cost,Active",
      `${uniqueCode},Residential Landscape,Confirm Service,Confirm Description,Confirm Spec,each,145,42,1.5,45,8,true`,
    ].join("\n");

    const response = await request.post("/api/pricing-library/import/confirm", {
      multipart: {
        file: {
          name: "confirm.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(csv, "utf8"),
        },
      },
    });

    expect(response.ok()).toBeTruthy();
    const payload = await response.json();
    expect(payload.dryRun).toBeFalsy();
    expect(payload.summary.rowsImported).toBeGreaterThan(0);

    const lookup = await client
      .from("estimate_labor_unit_defaults")
      .select("id,item_code")
      .eq("item_code", uniqueCode)
      .limit(1)
      .maybeSingle();

    expect(lookup.error).toBeNull();
    expect(lookup.data?.item_code).toBe(uniqueCode);

    await client.from("estimate_labor_unit_defaults").delete().eq("item_code", uniqueCode);
  });

  test("sample fixture supports dry run", async ({ request }) => {
    const fixturePath = join(process.cwd(), "e2e", "fixtures", "pricing-import-sample.csv");
    const fixture = readFileSync(fixturePath);

    const response = await request.post("/api/pricing-library/import/dry-run", {
      multipart: {
        file: {
          name: "pricing-import-sample.csv",
          mimeType: "text/csv",
          buffer: fixture,
        },
      },
    });

    expect(response.ok()).toBeTruthy();
    const payload = await response.json();
    expect(payload.summary.rowsProcessed).toBeGreaterThan(0);
  });
});
