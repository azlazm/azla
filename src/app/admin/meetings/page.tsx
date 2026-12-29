import { MeetingsView } from "@/components/admin/meetings";
import { requireAdmin } from "@/lib/admin/guard";
import { meetingSorts, meetingStatuses, type AdminMeetingRow } from "@/lib/admin/types";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; sort?: string; page?: string }> }) {
  const { supabase } = await requireAdmin();
  const params = await searchParams;
  const search = String(params.q ?? "").slice(0, 100);
  const status = meetingStatuses.find((s) => s === params.status) ?? null;
  const sort = meetingSorts.find((s) => s === params.sort) ?? "newest";
  const page = Math.min(100000, Math.max(1, Math.floor(Number(params.page)) || 1));
  const { data, error } = await supabase.rpc("admin_meetings", { p_search: search, p_status: status, p_sort: sort, p_page: page });
  const result = data as { total: number; rows: AdminMeetingRow[] } | null;
  return <MeetingsView result={error ? null : result} search={search} status={status} sort={sort} page={page} />;
}
