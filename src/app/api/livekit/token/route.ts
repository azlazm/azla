import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { joinToken, reserveSeat, roomMode } from "@/lib/livekit";
import { getMaintenance } from "@/lib/maintenance/status";
import { enforceTimeLimit } from "@/lib/meetings/limit";
import { parseCode } from "@/lib/meetings/schemas";
import type { Lobby, Person } from "@/lib/meetings/types";
import { createClient } from "@/lib/supabase/server";
import { chooseProvider, hmsJoin, reportLiveKitFailure } from "@/lib/video/hms";

const body = z.object({ code: z.string().max(200) });
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** Issues a short-lived video token (LiveKit, or 100ms as the backup), only to people the database has admitted. */
export async function POST(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return fail(403, "forbidden");
  const input = body.safeParse(await request.json().catch(() => null));
  const code = input.success ? parseCode(input.data.code) : null;
  if (!code) return fail(400, "invalid");

  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  if (!supabase || !claims) return fail(401, "unauthorized");

  // No token, and so no join or reconnect, during maintenance. Unreadable status counts as a refusal.
  const maintenance = await getMaintenance(supabase);
  if (!maintenance) return fail(503, "not_configured");
  if (maintenance.enabled) return fail(503, "maintenance");

  const limit = await supabase.rpc("allow_video_token");
  if (limit.error) return fail(503, "not_configured");
  if (!limit.data) return fail(429, "rate_limited");

  await enforceTimeLimit(supabase, code);
  const { data } = await supabase.rpc("meeting_lobby", { p_code: code });
  const lobby = data as Lobby | null;
  if (!lobby || lobby.mine !== "admitted" || lobby.status !== "live") return fail(403, "forbidden");

  const [people, rules, mode, capacity] = await Promise.all([
    supabase.rpc("meeting_people", { p_meeting: lobby.id }),
    supabase.from("meeting_permissions").select("allow_unmute, allow_screen_share").eq("meeting_id", lobby.id).single(),
    roomMode(supabase, lobby.id),
    supabase.rpc("meeting_capacity", { p_meeting: lobby.id }),
  ]);
  const me = ((people.data ?? []) as Person[]).find((p) => p.user_id === claims.sub);
  if (!me || !rules.data || !mode) return fail(403, "forbidden");

  if (capacity.error) return fail(503, "not_configured");
  // Decided here, never by the browser.
  const choice = await chooseProvider(lobby.id);
  if (choice.provider === "hms") {
    const joined = await hmsJoin(lobby.id, choice.room, { id: me.user_id, role: me.role }, capacity.data as number);
    if (joined === "full") return fail(409, "room_full");
    if (!joined) return fail(503, "not_configured");
    return NextResponse.json({ provider: "hms", token: joined.token }, { headers: { "Cache-Control": "no-store" } });
  }

  const host = ((people.data ?? []) as Person[]).find((p) => p.role === "host")?.user_id;
  const seat = await reserveSeat(lobby.id, me.user_id, host, capacity.data as number);
  if (seat === "unavailable") await reportLiveKitFailure();
  if (seat !== "ok") return seat === "full" ? fail(409, "room_full") : fail(503, "not_configured");

  const result = await joinToken(lobby.id, me.user_id, me.display_name, me.role, { ...rules.data, webinar: mode.webinar, presenter: mode.presenters.includes(me.user_id) });
  if (!result) return fail(503, "not_configured");
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
