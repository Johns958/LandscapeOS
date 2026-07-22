import { NextResponse } from "next/server";
import { runPricingImportConfirm } from "@/lib/pricing-import-workflow";
import type { PricingImportColumnMapping, PricingImportOptions } from "@/lib/pricing-import-types";

export const runtime = "nodejs";

function parseJson<T>(value: FormDataEntryValue | null): T | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  return JSON.parse(value) as T;
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "File is required." }, { status: 400 });
    }

    const mapping = parseJson<PricingImportColumnMapping>(formData.get("mapping"));
    const options = parseJson<Partial<PricingImportOptions>>(formData.get("options"));

    const buffer = Buffer.from(await file.arrayBuffer());

    const result = await runPricingImportConfirm({
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      fileBuffer: buffer,
      mapping,
      options,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Import failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
