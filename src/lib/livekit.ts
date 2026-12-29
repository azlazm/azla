import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";
import type { createClient } from "@/lib/supabase/server";
import { allowedSources, type MediaRules, type Role, type Source } from "@/lib/meetings/media";
import { roomIsFull } from "@/lib/meetings/capacity";
import type { Person } from "@/lib/meetings/types";
import { hmsEnd, hmsRemove, hmsRooms } from "@/lib/video/hms";

// Server only: never import this from a client component.
function config() {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  if (!url || !/^wss?:\/\//.test(url) || !key || !secret) return null;
  return { url, key, secret, service: new RoomServiceClient(url.replace(/^ws/, "http"), key, secret) };
}

const trackSources: Record<Source, TrackSource[]> = {
  camera: [TrackSource.CAMERA],
  microphone: [TrackSource.MICROPHONE],
  screen: [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO],
};

function permissions(role: Role, rules: MediaRules) {
  const sources = allowedSources(role, rules).flatMap((s) => trackSources[s]);
  // Data carries hand, chat and reaction signals; receivers check the sender. 
  // LiveKit reads an empty source list as "anything", so a viewer must also get canPublish: false.
  return { canSubscribe: true, canPublish: sources.length > 0, canPublishData: true, canPublishSources: sources };
}

export async function joinToken(room: string, identity: string, name: string, role: Role, rules: MediaRules) {
  const env = config();
  if (!env) return null;
  const token = new AccessToken(env.key, env.secret, { identity, name, ttl: "5m" });
  token.addGrant({ room, roomJoin: true, ...permissions(role, rules) });
  return { url: env.url, token: await token.toJwt() };
}

const isMissing = (error: unknown) => {
  const e = error as { code?: string; status?: number };
  return e?.code === "not_found" || e?.status === 404;
};

type Db = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** Whether the meeting is a webinar and who presents. Null when it cannot be read. */
export async function roomMode(supabase: Db, meeting: string) {
  const [mode, presenters] = await Promise.all([
    supabase.from("meetings").select("webinar").eq("id", meeting).single(),
    supabase.from("meeting_participants").select("user_id").eq("meeting_id", meeting).eq("status", "admitted").eq("is_presenter", true),
  ]);
  if (!mode.data || presenters.error) return null;
  return { webinar: mode.data.webinar as boolean, presenters: (presenters.data ?? []).map((row) => row.user_id as string) };
}

function samePermission(current: { canPublish?: boolean; canPublishSources?: TrackSource[] } | undefined, next: ReturnType<typeof permissions>) {
  const list = (sources: TrackSource[] = []) => [...sources].sort().join();
  return !!current && current.canPublish === next.canPublish && list(current.canPublishSources) === list(next.canPublishSources);
}

/** Removes outsiders, and anyone whose host rights changed, from a 100ms room. */
async function syncHms(supabase: Db, meeting: string) {
  const rooms = await hmsRooms(meeting);
  if (!rooms) return false;
  if (!rooms.length) return true;
  const people = await supabase.rpc("meeting_people", { p_meeting: meeting });
  if (people.error) return false;
  const admitted = new Map(((people.data ?? []) as Person[]).filter((p) => p.status === "admitted").map((p) => [p.user_id, p.role]));
  return hmsRemove(meeting, ({ userId, role }) => {
    const now = admitted.get(userId);
    return !!now && role === (now === "participant" ? "guest" : "host");
  });
}

/** Makes the live room match the database: removes outsiders and re-applies permissions. */
export async function syncRoom(supabase: Db, meeting: string) {
  const [livekit, hms] = await Promise.all([syncLiveKit(supabase, meeting), syncHms(supabase, meeting)]);
  return livekit && hms;
}

async function syncLiveKit(supabase: Db, meeting: string) {
  const env = config();
  if (!env) return true;
  try {
    const connected = await env.service.listParticipants(meeting);
    if (!connected.length) return true;
    const [people, rules, mode] = await Promise.all([
      supabase.rpc("meeting_people", { p_meeting: meeting }),
      supabase.from("meeting_permissions").select("allow_unmute, allow_screen_share").eq("meeting_id", meeting).single(),
      roomMode(supabase, meeting),
    ]);
    if (people.error || !rules.data || !mode) return false;
    const admitted = new Map(((people.data ?? []) as Person[]).filter((p) => p.status === "admitted").map((p) => [p.user_id, p.role]));
    await Promise.all(connected.map(({ identity, permission }) => {
      const role = admitted.get(identity);
      if (!role) return env.service.removeParticipant(meeting, identity);
      const next = permissions(role, { ...rules.data, webinar: mode.webinar, presenter: mode.presenters.includes(identity) });
      return samePermission(permission, next) ? null : env.service.updateParticipant(meeting, identity, { permission: next });
    }));
    return true;
  } catch (error) {
    if (isMissing(error)) return true;
    console.error("LiveKit sync failed", error);
    return false;
  }
}

export async function closeRoom(meeting: string) {
  const [livekit, hms] = await Promise.all([closeLiveKitRoom(meeting), hmsEnd(meeting)]);
  return livekit && hms;
}

async function closeLiveKitRoom(meeting: string) {
  const env = config();
  if (!env) return true;
  try {
    await env.service.deleteRoom(meeting);
    return true;
  } catch (error) {
    if (isMissing(error)) return true;
    console.error("LiveKit delete failed", error);
    return false;
  }
}

/** Disconnects everyone from every video room. Meetings themselves are not ended. */
export async function closeAllRooms() {
  const [livekit, hms] = await Promise.all([closeAllLiveKitRooms(), hmsEnd()]);
  return livekit && hms;
}

async function closeAllLiveKitRooms() {
  const env = config();
  if (!env) return true;
  try {
    const rooms = await env.service.listRooms();
    const done = await Promise.all(rooms.map((room) => closeLiveKitRoom(room.name)));
    return done.every(Boolean);
  } catch (error) {
    console.error("LiveKit list failed", error);
    return false;
  }
}

/** Turns off a live microphone or camera. Returns how many were turned off, or null on failure. */
export async function muteSource(meeting: string, identities: string[], source: Source) {
  const env = config();
  if (!env) return null;
  try {
    const connected = await env.service.listParticipants(meeting);
    const tracks = connected
      .filter((p) => identities.includes(p.identity))
      .flatMap((p) => p.tracks.filter((t) => !t.muted && trackSources[source].includes(t.source)).map((t) => [p.identity, t.sid]));
    await Promise.all(tracks.map(([identity, sid]) => env.service.mutePublishedTrack(meeting, identity, sid, true)));
    return tracks.length;
  } catch (error) {
    if (isMissing(error)) return 0;
    console.error("LiveKit mute failed", error);
    return null;
  }
}

/** Open rooms and connected people, or null when the video server cannot be reached. */
export async function liveStats() {
  const env = config();
  if (!env) return null;
  try {
    const rooms = await env.service.listRooms();
    return { rooms: rooms.length, connections: rooms.reduce((sum, r) => sum + r.numParticipants, 0) };
  } catch (error) {
    console.error("LiveKit list failed", error);
    return null;
  }
}

/** Who is in the video room right now, or null when the video server cannot be reached. */
export async function connectedIds(meeting: string) {
  const env = config();
  if (!env) return null;
  try {
    return (await env.service.listParticipants(meeting)).map((p) => p.identity);
  } catch (error) {
    if (isMissing(error)) return [];
    console.error("LiveKit list failed", error);
    return null;
  }
}

/** Removes one person from every open room. */
export async function disconnectUser(userId: string) {
  const [livekit, hms] = await Promise.all([disconnectLiveKitUser(userId), hmsRemove(undefined, (peer) => peer.userId !== userId)]);
  return livekit && hms;
}

async function disconnectLiveKitUser(userId: string) {
  const env = config();
  if (!env) return true;
  try {
    const rooms = await env.service.listRooms();
    await Promise.all(rooms.map((room) => env.service.removeParticipant(room.name, userId).catch((error) => {
      if (!isMissing(error)) throw error;
    })));
    return true;
  } catch (error) {
    console.error("LiveKit disconnect failed", error);
    return false;
  }
}

/** Refuses a full room, and makes LiveKit itself enforce the limit against simultaneous joins. */
export async function reserveSeat(room: string, identity: string, host: string | undefined, capacity: number) {
  const env = config();
  if (!env) return "unavailable" as const;
  try {
    const connected = await env.service.listParticipants(room).catch((error) => {
      if (isMissing(error)) return [];
      throw error;
    });
    if (roomIsFull(connected.map((p) => p.identity), identity, host, capacity)) return "full" as const;
    // Keeps the limit of a room that is already open.
    await env.service.createRoom({ name: room, maxParticipants: capacity });
    return "ok" as const;
  } catch (error) {
    console.error("LiveKit capacity check failed", error);
    return "unavailable" as const;
  }
}
