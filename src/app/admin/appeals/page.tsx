import { AppealsView, type AdminAppeal } from "@/components/admin/appeals";
import { requireAdmin } from "@/lib/admin/guard";
import { appealStatuses } from "@/lib/appeals/schema";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; sort?: string; page?: string }> }) {
  const { supabase } = await requireAdmin();
  const params = await searchParams;
  const q = (params.q ?? "").slice(0, 100);
  const status = appealStatuses.find((s) => s === params.status) ?? null;
  const sort = params.sort === "oldest" ? "oldest" as const : "newest" as const;
  const page = Math.min(100000, Math.max(1, Math.floor(Number(params.page)) || 1));
  const { data } = await supabase.rpc("admin_appeals", { p_search: q, p_status: status, p_sort: sort, p_page: page });
  return <AppealsView data={(data as { total: number; rows: AdminAppeal[] } | null) ?? null} q={q} status={status} sort={sort} page={page} />;
}
