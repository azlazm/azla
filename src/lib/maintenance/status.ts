import type { createClient } from "@/lib/supabase/server";

export type Maintenance = { enabled: boolean; message: string };
type Db = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** Server side read. Null when it cannot be read; callers that hand out access must then refuse. */
export async function getMaintenance(supabase: Db) {
  const { data, error } = await supabase.rpc("maintenance_status");
  return error || !data ? null : (data as Maintenance);
}
