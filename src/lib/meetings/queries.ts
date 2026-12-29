import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { visibleMeetings, type Hidden } from "./history-logic";
import type { MeetingRow } from "./types";

/** Read once per request, however many callers ask. */
export const session = cache(async () => {
  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  if (!supabase || !claims) redirect("/sign-in");
  return { supabase, userId: claims.sub };
});

/** Meetings visible to the signed-in user (enforced by RLS), without the history they cleared. */
export async function listMeetings(): Promise<MeetingRow[]> {
  const { supabase, userId } = await session();
  const [{ data }, { data: hidden }] = await Promise.all([
    supabase
      .from("meetings")
      .select("id, code, title, status, created_at, ended_at, host_id, meeting_schedules(starts_at)")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("meeting_history_hidden").select("meeting_id, hidden_at"),
  ]);
  const rows = (data ?? []).map(({ meeting_schedules, host_id, ...m }) => {
    const schedule = Array.isArray(meeting_schedules) ? meeting_schedules[0] : meeting_schedules;
    return { ...m, mine: host_id === userId, starts_at: (schedule as { starts_at: string } | null | undefined)?.starts_at ?? null } as MeetingRow;
  });
  return visibleMeetings(rows, (hidden ?? []) as Hidden[]);
}
