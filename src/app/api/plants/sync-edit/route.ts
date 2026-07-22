import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 500 });
  }

  const body = await request.json();
  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const { data, error } = await supabase.rpc("update_plant_and_sync_pricing_library_item", {
    p_plant_id: body.plantId,
    p_common_name: body.commonName,
    p_botanical_name: body.botanicalName,
    p_category: body.category,
    p_container_size: body.containerSize,
    p_unit_cost: body.unitCost,
    p_sell_price: body.sellPrice,
    p_notes: body.notes,
    p_actor: null,
    p_source: "edit",
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ result: data ?? null });
}