import { closeRoom } from "@/lib/livekit";
import type { createClient } from "@/lib/supabase/server";

// Server only.
type Db = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/**
 * Lets the database end a meeting whose free hour is over, then closes its video room.
 * Returns the time left, or null when there is no limit.
 */
export async function enforceTimeLimit(supabase: Db, code: string) {
  const { data, error } = await supabase.rpc("check_time_limit", { p_code: code });
  if (error || !data) return null;
  const state = data as { id: string; status: string; seconds_left: number | null; crowded?: boolean };
  if (state.status === "ended") await closeRoom(state.id);
  return state.seconds_left === null ? null : { seconds: state.seconds_left, crowded: state.crowded === true };
}
