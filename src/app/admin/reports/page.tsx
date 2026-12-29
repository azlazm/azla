import { ReportsView } from "@/components/admin/reports";
import { requireAdmin } from "@/lib/admin/guard";
import { periods, reportStatuses, type Analytics, type UserReport } from "@/lib/admin/types";

export default async function Page({ searchParams }: { searchParams: Promise<{ period?: string; status?: string; page?: string }> }) {
  const { supabase, role } = await requireAdmin();
  const params = await searchParams;
  const period = periods.find((p) => p === params.period) ?? "day";
  const status = reportStatuses.find((s) => s === params.status) ?? "pending";
  const page = Math.min(100000, Math.max(1, Math.floor(Number(params.page)) || 1));
  const [analytics, reports] = await Promise.all([
    supabase.rpc("admin_analytics", { p_period: period }),
    supabase.rpc("admin_reports", { p_status: status, p_page: page }),
  ]);
  return (
    <ReportsView analytics={(analytics.data as Analytics | null) ?? null} period={period} status={status} page={page}
      reports={(reports.data as { total: number; rows: UserReport[] } | null) ?? null} superAdmin={role === "super_admin"} />
  );
}
