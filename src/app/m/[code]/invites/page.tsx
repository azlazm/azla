import { notFound, redirect } from "next/navigation";
import { InvitesView, type Invite } from "@/components/meetings/invites";
import { getEnv } from "@/lib/env";
import { parseCode } from "@/lib/meetings/schemas";
import type { Lobby } from "@/lib/meetings/types";
import { createClient } from "@/lib/supabase/server";

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const code = parseCode((await params).code);
  if (!code) notFound();
  const supabase = await createClient();
  if (!supabase || !(await supabase.auth.getClaims()).data?.claims) redirect("/sign-in");
  const lobby = (await supabase.rpc("meeting_lobby", { p_code: code })).data as Lobby | null;
  if (!lobby) notFound();
  // The database refuses the list to anyone but the host and co-hosts.
  const [list, meeting, capacity] = await Promise.all([
    supabase.rpc("list_invites", { p_meeting: lobby.id }),
    supabase.from("meetings").select("invite_only, max_participants").eq("id", lobby.id).single(),
    supabase.rpc("meeting_capacity", { p_meeting: lobby.id }),
  ]);
  if (list.error || !meeting.data || capacity.error) notFound();
  return <InvitesView meeting={lobby.id} code={lobby.code} title={lobby.title} siteUrl={getEnv()!.siteUrl} invites={list.data as Invite[]}
    inviteOnly={meeting.data.invite_only} max={meeting.data.max_participants} capacity={capacity.data as number} />;
}
