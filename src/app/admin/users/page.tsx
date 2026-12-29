import { UsersView } from "@/components/admin/users";
import { requireAdmin } from "@/lib/admin/guard";
import { accountStates, type UserRow } from "@/lib/admin/types";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; state?: string; page?: string }> }) {
  const { supabase } = await requireAdmin();
  const query = await searchParams;
  const search = typeof query.q === "string" ? query.q.slice(0, 100) : "";
  const state = accountStates.find((s) => s === query.state) ?? null;
  const page = Math.min(Math.max(Math.trunc(Number(query.page)) || 1, 1), 100_000);
  const { data, error } = await supabase.rpc("admin_users", { p_search: search, p_state: state, p_page: page });
  if (error) throw new Error("Could not load accounts");
  const result = data as { total: number; rows: UserRow[] };
  return <UsersView rows={result.rows} total={result.total} search={search} state={state} page={page} />;
}
