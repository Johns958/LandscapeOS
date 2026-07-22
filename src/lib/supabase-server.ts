import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const supabaseServiceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "development-key";

export function createServerSupabaseClient() {
  return createClient<Database>(supabaseUrl, supabaseServiceRoleKey);
}
