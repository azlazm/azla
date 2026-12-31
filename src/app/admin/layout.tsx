import { AdminFrame } from "@/components/admin/shell";
import { hasRecentTotp } from "@/lib/admin/guard";
import { createClient } from "@/lib/supabase/server";

/**
 * Keeps the menu and header on screen while moving between admin pages, so only the content waits.
 * This only decides what to draw: every page still calls requireAdmin, and so does the database.
 */
export default async function Layout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  let admin = false;
  if (supabase && claims && hasRecentTotp(claims)) {
    const { data: role } = await supabase.rpc("my_admin_role");
    admin = role === "admin" || role === "super_admin";
  }
  return <AdminFrame admin={admin}>{children}</AdminFrame>;
}
