import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import type { Capacity, Plan } from "./types";

/** Price list for the public page. Visitors have no table access, so the server reads it. */
export async function publicPlans() {
  const { data, error } = (await createServiceClient()?.from("premium_plans").select("id, duration_days, price_minor, currency, is_active")
    .eq("is_active", true).order("duration_days", { nullsFirst: false })) ?? { data: null, error: null };
  if (error) console.error("Price list read failed", error.message);
  return (data ?? []) as Plan[];
}

export async function publicCapacity() {
  const { data } = (await createServiceClient()?.from("meeting_capacity_policies").select("tier, max_participants")) ?? { data: null };
  return (data ?? []) as Capacity[];
}
