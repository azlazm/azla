import "server-only";
import type { Role } from "@/lib/meetings/media";
import { createServiceClient } from "@/lib/supabase/admin";
import { appClaims, managementClaims, signHms } from "./hms-token";
import type { Provider } from "./types";

// Server only. 100ms's documented REST API (https://api.100ms.live/v2).
const names = ["HMS_ACCESS_KEY", "HMS_SECRET", "HMS_TEMPLATE_ID"] as const;

export const missingHmsVariables = () => [...names, "SUPABASE_SERVICE_ROLE_KEY"].filter((name) => !process.env[name]);

function config() {
  const { HMS_ACCESS_KEY: accessKey, HMS_SECRET: secret, HMS_TEMPLATE_ID: template } = process.env;
  return accessKey && secret && template ? { accessKey, secret, template } : null;
}

/** Returns the response body, or null when 100ms says the thing does not exist. Throws otherwise. */
async function api(path: string, body?: object): Promise<Record<string, unknown> | null> {
  const env = config()!;
  const response = await fetch(`https://api.100ms.live/v2${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${signHms(env, managementClaims, 120)}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`100ms ${response.status}`);
  return response.json();
}

/** Which provider the meeting uses. Anything unexpected means LiveKit, as before this feature. */
export async function chooseProvider(meeting: string): Promise<{ provider: Provider; room: string | null }> {
  const fallback = { provider: "livekit" as const, room: null };
  const service = createServiceClient();
  if (!service) return fallback;
  const { data, error } = await service.rpc("hms_choose", { p_meeting: meeting, p_ready: config() !== null });
  return error || !data ? fallback : (data as { provider: Provider; room: string | null });
}

export async function reportLiveKitFailure() {
  await createServiceClient()?.rpc("hms_livekit_failed");
}

/** A token for one admitted person. The caller has already checked who they are and what they may do. */
export async function hmsJoin(meeting: string, room: string | null, person: { id: string; role: Role }, capacity: number) {
  const env = config();
  const service = createServiceClient();
  if (!env || !service) return null;
  const seat = await service.rpc("hms_seat", { p_meeting: meeting, p_user: person.id, p_capacity: capacity });
  if (seat.error) return null;
  if (!seat.data) return "full" as const;
  try {
    let id = room;
    if (!id) {
      // 100ms returns the existing room when the name is already taken.
      const created = await api("/rooms", { name: `azla-${meeting}`, template_id: env.template });
      id = typeof created?.id === "string" ? created.id : null;
      if (!id) return null;
      await service.rpc("hms_set_room", { p_meeting: meeting, p_room: id });
    }
    const role = person.role === "participant" ? "guest" : "host";
    // Short-lived, so someone who is removed cannot return with an old token for long.
    return { token: signHms(env, appClaims(id, person.id, role), 300) };
  } catch (error) {
    console.error("100ms join failed", error);
    return null;
  }
}

/** The 100ms rooms of one meeting, or of every live meeting. Null when they cannot be read. */
export async function hmsRooms(meeting?: string): Promise<string[] | null> {
  const service = createServiceClient();
  // Without credentials this feature has never been usable, so there is nothing to find.
  if (!service || !config()) return [];
  const { data, error } = await service.rpc("hms_rooms", { p_meeting: meeting ?? null });
  // Before migration 0026 the function does not exist.
  if (error) return error.code === "PGRST202" ? [] : null;
  return (data ?? []) as string[];
}

type Peer = { id: string; user_id: string; role: string };
async function peers(room: string): Promise<Peer[]> {
  const data = await api(`/active-rooms/${encodeURIComponent(room)}/peers`);
  return Object.values((data?.peers ?? {}) as Record<string, Peer>);
}

async function eachRoom(meeting: string | undefined, job: (room: string) => Promise<unknown>) {
  const rooms = await hmsRooms(meeting);
  if (!rooms) return false;
  try {
    await Promise.all(rooms.map(job));
    return true;
  } catch (error) {
    console.error("100ms request failed", error);
    return false;
  }
}

/** Ends the video session of a meeting (or of all live meetings). */
export const hmsEnd = (meeting?: string) =>
  eachRoom(meeting, (room) => api(`/active-rooms/${encodeURIComponent(room)}/end-room`, { reason: "Closed by AZLA", lock: false }));

/** Removes everyone for whom `keep` says no. */
export const hmsRemove = (meeting: string | undefined, keep: (peer: { userId: string; role: string }) => boolean) =>
  eachRoom(meeting, async (room) => {
    const gone = (await peers(room)).filter((p) => !keep({ userId: p.user_id, role: p.role }));
    await Promise.all(gone.map((p) => api(`/active-rooms/${encodeURIComponent(room)}/remove-peers`, { peer_id: p.id, reason: "Removed by AZLA" })));
  });
