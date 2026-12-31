import { loadRoom } from "@/lib/meetings/room-data";
import { parseCode } from "@/lib/meetings/schemas";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * The meeting screen reads this to stay up to date. Unlike a page refresh it keeps working after a new
 * deployment without reloading the browser, which would cut the call. It only reads, with the caller's
 * own session, so the database rules are the same as for the page.
 */
export async function GET(_: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = parseCode((await params).code);
  if (!code) return reply(null, 404);
  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  if (!supabase || !claims) return reply(null, 401);
  // The page is guarded by the proxy, which does not cover /api.
  if ((await supabase.rpc("my_account_blocked")).data === true) return reply(null, 403);
  const room = await loadRoom(supabase, code);
  return room ? reply(room) : reply(null, 404);
}
