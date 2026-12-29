import { DashboardView } from "@/components/admin/views";
import { requireAdmin } from "@/lib/admin/guard";
import type { AuditRow, Stats } from "@/lib/admin/types";
import { liveStats } from "@/lib/livekit";

export default async function Page() {
  const { supabase } = await requireAdmin();
  const [stats, audit, video] = await Promise.all([supabase.rpc("admin_stats"), supabase.rpc("admin_audit"), liveStats()]);
  return (
    <DashboardView stats={(stats.data as Stats | null) ?? null} health={{ database: !stats.error, video }}
      recent={((audit.data ?? []) as AuditRow[]).slice(0, 10)} />
  );
}
