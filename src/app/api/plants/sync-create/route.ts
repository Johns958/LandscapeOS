import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Missing Supabase server environment variables.");
}

const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function toOptionalText(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text : null;
}

function toOptionalNumber(value: unknown): number | null {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const commonName = String(body.commonName ?? "").trim();
    if (!commonName) {
      return NextResponse.json({ error: "Common name is required." }, { status: 400 });
    }

    const botanicalName = toOptionalText(body.botanicalName);
    const category = toOptionalText(body.category);
    const containerSize = toOptionalText(body.containerSize);
    const unitCost = toOptionalNumber(body.unitCost);
    const sellPrice = toOptionalNumber(body.sellPrice);
    const notes = toOptionalText(body.notes);

    const { data, error } = await supabaseAdmin.rpc(
      "create_plant_and_sync_pricing_library_item",
      {
        p_common_name: commonName,
        p_botanical_name: botanicalName,
        p_category: category,
        p_container_size: containerSize,
        p_unit_cost: unitCost,
        p_sell_price: sellPrice,
        p_notes: notes,
      }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ result: data });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unexpected error",
      },
      { status: 500 }
    );
  }
}
