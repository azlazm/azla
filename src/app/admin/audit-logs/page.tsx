import { AuditView } from "@/components/admin/views";
import { requireAdmin } from "@/lib/admin/guard";
import { auditActions, type AuditRow } from "@/lib/admin/types";

export default async function Page({ searchParams }: { searchParams: Promise<{ action?: string }> }) {
  const { supabase } = await requireAdmin();
  const wanted = (await searchParams).action;
  const action = auditActions.find((a) => a === wanted) ?? null;
  const { data } = await supabase.rpc("admin_audit", { p_action: action });
  return <AuditView rows={(data ?? []) as AuditRow[]} action={action} />;
}
