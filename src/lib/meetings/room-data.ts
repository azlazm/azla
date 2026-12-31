import { getMaintenance } from "@/lib/maintenance/status";
import { enforceTimeLimit } from "@/lib/meetings/limit";
import type { Lobby, Person, RoomSettings } from "@/lib/meetings/types";
import type { createClient } from "@/lib/supabase/server";

// Server only. The meeting page and its refresh address read the same data through this.
type Db = NonNullable<Awaited<ReturnType<typeof createClient>>>;

export async function loadRoom(supabase: Db, code: string) {
  // Before reading the meeting, so that an expired one is shown as ended.
  const timeLimit = await enforceTimeLimit(supabase, code);
  const { data } = await supabase.rpc("meeting_lobby", { p_code: code });
  if (!data) return null;
  const lobby = data as Lobby;

  const maintenance = (await getMaintenance(supabase))?.enabled === true;

  let people: Person[] = [];
  let settings: RoomSettings | null = null;
  let presenters: string[] = [];
  let startedAt: string | null = null;
  let schedule: { starts_at: string; duration_minutes: number } | null = null;
  if (lobby.mine === "admitted") {
    const [list, meeting, permissions, planned, speakers] = await Promise.all([
      supabase.rpc("meeting_people", { p_meeting: lobby.id }),
      supabase.from("meetings").select("is_locked, waiting_room, webinar, started_at").eq("id", lobby.id).single(),
      supabase.from("meeting_permissions").select("allow_screen_share, allow_chat, allow_private_chat, allow_unmute, allow_whiteboard").eq("meeting_id", lobby.id).single(),
      supabase.from("meeting_schedules").select("starts_at, duration_minutes").eq("meeting_id", lobby.id).maybeSingle(),
      supabase.from("meeting_participants").select("user_id").eq("meeting_id", lobby.id).eq("status", "admitted").eq("is_presenter", true),
    ]);
    presenters = (speakers.data ?? []).map((row) => row.user_id as string);
    schedule = planned.data;
    people = (list.data ?? []) as Person[];
    startedAt = meeting.data?.started_at ?? null;
    if (meeting.data && permissions.data)
      settings = { locked: meeting.data.is_locked, waiting_room: meeting.data.waiting_room, webinar: meeting.data.webinar, ...permissions.data };
  }
  return { lobby, people, settings, presenters, startedAt, timeLimit, maintenance, schedule };
}

export type RoomData = NonNullable<Awaited<ReturnType<typeof loadRoom>>>;
