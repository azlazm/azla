import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getMaintenance } from "@/lib/maintenance/status";
import { enforceTimeLimit } from "@/lib/meetings/limit";
import { parseCode } from "@/lib/meetings/schemas";
import type { Lobby, Person } from "@/lib/meetings/types";
import { createClient } from "@/lib/supabase/server";
import { backupLink, prepareBackup } from "@/lib/video/samba";

const body = z.object({ code: z.string().max(200), action: z.enum(["state", "token", "joined"]) });
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** Which connection a meeting uses, for people the database has admitted. */
export async function POST(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return reply({ error: "forbidden" }, 403);
  const input = body.safeParse(await request.json().catch(() => null));
  const code = input.success ? parseCode(input.data.code) : null;
  if (!input.success || !code) return reply({ error: "invalid" }, 400);

  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  if (!supabase || !claims) return reply({ error: "unauthorized" }, 401);

  const maintenance = await getMaintenance(supabase);
  if (!maintenance) return reply({ error: "not_configured" }, 503);
  if (maintenance.enabled) return reply({ connection: null, optimizing: false });

  await enforceTimeLimit(supabase, code);
  const { data } = await supabase.rpc("meeting_lobby", { p_code: code });
  const lobby = data as Lobby | null;
  if (!lobby || lobby.mine !== "admitted" || lobby.status !== "live") return reply({ connection: null, optimizing: false });

  if (input.data.action === "joined") {
    const { error } = await supabase.rpc("video_joined", { p_meeting: lobby.id });
    return reply({ ok: !error }, error ? 503 : 200);
  }

  if (input.data.action === "token") {
    const limit = await supabase.rpc("allow_video_token");
    if (limit.error) return reply({ error: "not_configured" }, 503);
    if (!limit.data) return reply({ error: "rate_limited" }, 429);
    const people = await supabase.rpc("meeting_people", { p_meeting: lobby.id });
    const me = ((people.data ?? []) as Person[]).find((p) => p.user_id === claims.sub);
    if (!me) return reply({ error: "forbidden" }, 403);
    const link = await backupLink(lobby.id, { id: me.user_id, name: me.display_name });
    return link ? reply({ link }) : reply({ error: "unavailable" }, 503);
  }

  const state = await supabase.rpc("video_heartbeat", { p_meeting: lobby.id });
  // Before the database part is installed, or if it fails, meetings behave as they did.
  if (state.error) return reply({ error: "not_configured" }, 503);
  const result = state.data as { connection: "primary" | "backup"; optimizing: boolean } | null;
  if (result?.optimizing && result.connection === "primary") {
    const capacity = await supabase.rpc("meeting_capacity", { p_meeting: lobby.id });
    if (!capacity.error) await prepareBackup(lobby.id, capacity.data as number);
  }
  return reply(result ?? { connection: null, optimizing: false });
}
