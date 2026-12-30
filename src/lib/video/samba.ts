import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSambaRoom, createSambaToken, sambaConfig, sambaVariables } from "./samba-api";

// Server only.
export const missingSambaVariables = () => [...sambaVariables, "SUPABASE_SERVICE_ROLE_KEY"].filter((name) => !process.env[name]);

/** Creates the backup room, once per meeting and attempt. On failure everyone stays on LiveKit. */
export async function prepareBackup(meeting: string, capacity: number) {
  const service = createServiceClient();
  if (!service) return;
  const { data: attempt } = await service.rpc("video_claim", { p_meeting: meeting });
  if (!attempt) return;
  const config = sambaConfig(process.env);
  let room: { id: string; url: string } | null = null;
  try {
    if (config) room = await createSambaRoom(config, meeting, capacity);
  } catch (error) {
    console.error("Backup room failed", error instanceof Error ? error.message : error);
  }
  await service.rpc("video_prepared", { p_meeting: meeting, p_attempt: attempt, p_room: room?.id ?? null, p_url: room?.url ?? null });
}

/** A join link for a person the caller has already checked, or null when the meeting is not on the backup. */
export async function backupLink(meeting: string, person: { id: string; name: string }) {
  const service = createServiceClient();
  const config = sambaConfig(process.env);
  if (!service || !config) return null;
  const { data } = await service.rpc("video_room", { p_meeting: meeting });
  const room = (data as { room: string | null } | null)?.room;
  if (!room) return null;
  try {
    return (await createSambaToken(config, room, person, 120)).link;
  } catch (error) {
    console.error("Backup token failed", error instanceof Error ? error.message : error);
    return null;
  }
}
