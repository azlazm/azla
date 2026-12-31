import type { Viewport } from "next";
import { notFound, redirect } from "next/navigation";
import { Room } from "@/components/meetings/room";
import { getEnv } from "@/lib/env";
import { parseCode } from "@/lib/meetings/schemas";
import { loadRoom } from "@/lib/meetings/room-data";
import { createClient } from "@/lib/supabase/server";

// Lets the meeting shrink above an on-screen keyboard and reach around notches.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const code = parseCode((await params).code);
  if (!code) notFound();
  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  if (!supabase || !claims) redirect(`/sign-in?next=/m/${code}`);
  const room = await loadRoom(supabase, code);
  if (!room) notFound();
  return <Room {...room} userId={claims.sub} link={`${getEnv()!.siteUrl}/m/${room.lobby.code}`} />;
}
