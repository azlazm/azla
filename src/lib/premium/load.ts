import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Capacity, MyPremium, Plan } from "./types";

/** The signed-in account's own status, decided by the database. */
export async function loadPremium() {
  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  if (!supabase || !claims) redirect("/sign-in");
  const [status, list, limits] = await Promise.all([
    supabase.rpc("my_premium"),
    supabase.from("premium_plans").select("id, duration_days, price_minor, currency, is_active").eq("is_active", true).order("duration_days", { nullsFirst: false }),
    supabase.from("meeting_capacity_policies").select("tier, max_participants"),
  ]);
  if (status.error) throw new Error("Could not load Premium status");
  return { supabase, userId: claims.sub, premium: status.data as MyPremium, plans: (list.data ?? []) as Plan[], capacity: (limits.data ?? []) as Capacity[] };
}
