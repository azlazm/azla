import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** True when the session passed a two-factor check within the last 8 hours. */
export function hasRecentTotp(claims: { aal?: unknown; amr?: unknown }) {
  const factor = (claims.amr as { method: string; timestamp: number }[] | undefined)?.find((m) => /totp/.test(m.method));
  return claims.aal === "aal2" && factor !== undefined && factor.timestamp > Date.now() / 1000 - 8 * 3600;
}

/** For admin pages. The database checks the same rules again on every query. */
export async function requireAdmin() {
  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  if (!supabase || !claims) redirect("/admin/login");
  const { data: role } = await supabase.rpc("my_admin_role");
  if (role !== "admin" && role !== "super_admin") notFound();
  if (!hasRecentTotp(claims)) redirect("/admin/login");
  return { supabase, userId: claims.sub, role: role as string };
}
