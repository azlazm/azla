import type { Viewport } from "next";
import { notFound, redirect } from "next/navigation";
import { Room } from "@/components/meetings/room";
import { getEnv } from "@/lib/env";
import { getMaintenance } from "@/lib/maintenance/status";
import { enforceTimeLimit } from "@/lib/meetings/limit";
import { parseCode } from "@/lib/meetings/schemas";
import type { Lobby, Person, RoomSettings } from "@/lib/meetings/types";
import { createClient } from "@/lib/supabase/server";

// Lets the meeting shrink above an on-screen keyboard and reach around notches.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const code = parseCode((await params).code);
  if (!code) notFound();
  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  if (!supabase || !claims) redirect(`/sign-in?next=/m/${code}`);
  // Before reading the meeting, so that an expired one is shown as ended.
  const timeLimit = await enforceTimeLimit(supabase, code);
  const { data } = await supabase.rpc("meeting_lobby", { p_code: code });
  if (!data) notFound();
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
  return <Room lobby={lobby} people={people} settings={settings} userId={claims.sub} presenters={presenters} startedAt={startedAt} timeLimit={timeLimit} maintenance={maintenance} schedule={schedule} link={`${getEnv()!.siteUrl}/m/${lobby.code}`} />;
}
