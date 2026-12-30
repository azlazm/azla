import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSambaRoom, createSambaToken, deleteSambaRoom, sambaConfig, sambaVariables } from "./samba-api";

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
  await service.rpc("video_set_capacity", { p_meeting: meeting, p_capacity: capacity });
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

type OpenRoom = { meeting: string; room: string; capacity: number | null };
// PGRST202: the database part is not installed, so there is nothing to disconnect.
const absent = (error: { code?: string }) => error.code === "PGRST202";

async function openRooms(meeting: string | null, user: string | null) {
  const service = createServiceClient();
  if (!service) return { service: null, rooms: [] as OpenRoom[], ok: true };
  const { data, error } = await service.rpc("video_open_rooms", { p_meeting: meeting, p_user: user });
  return { service, rooms: (data ?? []) as OpenRoom[], ok: !error || absent(error) };
}

/** Deletes the backup room of one meeting, or of every meeting. True when nobody is left on it. */
export async function closeBackup(meeting: string | null) {
  const { service, rooms, ok } = await openRooms(meeting, null);
  if (!service || !rooms.length) return ok;
  const config = sambaConfig(process.env);
  if (!config) return false;
  const done = await Promise.all(rooms.map(async (open) => {
    try {
      await deleteSambaRoom(config, open.room);
      return !(await service.rpc("video_closed", { p_meeting: open.meeting })).error;
    } catch (error) {
      console.error("Backup close failed", error instanceof Error ? error.message : error);
      return false;
    }
  }));
  return ok && done.every(Boolean);
}

/** Moves everyone who may stay to a new room, then deletes the old one. */
async function replaceRoom(open: OpenRoom) {
  const service = createServiceClient();
  const config = sambaConfig(process.env);
  if (!service || !config) return false;
  try {
    const next = await createSambaRoom(config, open.meeting, open.capacity ?? 100);
    const { data } = await service.rpc("video_rotate", { p_meeting: open.meeting, p_room: next.id, p_url: next.url });
    if (!data) {
      await deleteSambaRoom(config, next.id);
      return closeBackup(open.meeting);
    }
    await deleteSambaRoom(config, open.room);
    return true;
  } catch (error) {
    console.error("Backup replace failed", error instanceof Error ? error.message : error);
    // Without a replacement, close the room: the others return to the primary connection.
    return closeBackup(open.meeting);
  }
}

/** After someone was removed from a meeting. */
export async function dropBackupOutsiders(meeting: string) {
  const { service, rooms, ok } = await openRooms(meeting, null);
  if (!service || !rooms.length) return ok;
  const { data, error } = await service.rpc("video_has_outsider", { p_meeting: meeting });
  if (error) return false;
  return data ? replaceRoom(rooms[0]) : true;
}

/** After an account was suspended or deleted. */
export async function removeFromBackup(user: string) {
  const { rooms, ok } = await openRooms(null, user);
  const done = await Promise.all(rooms.map(replaceRoom));
  return ok && done.every(Boolean);
}
