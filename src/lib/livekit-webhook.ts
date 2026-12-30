// What AZLA keeps from a LiveKit webhook. No names, and nothing until the signature has been checked.

type Stamp = bigint | number | string | undefined;
export type Incoming = {
  event: string; id: string; createdAt?: Stamp;
  room?: { sid?: string; creationTime?: Stamp };
  participant?: { sid?: string; identity?: string; joinedAt?: Stamp; joinedAtMs?: Stamp };
};

const tracked = ["room_started", "room_finished", "participant_joined", "participant_left", "participant_connection_aborted"];
const time = (value: Stamp, unit = 1000) => (value && Number(value) > 0 ? new Date(Number(value) * unit).toISOString() : null);

/** The database call for one event, or null for events that do not matter to usage. */
export function toRecord(e: Incoming) {
  if (!tracked.includes(e.event) || !e.id) return null;
  return {
    p_id: e.id, p_type: e.event, p_at: time(e.createdAt) ?? new Date().toISOString(),
    p_room: e.room?.sid || null, p_room_started: time(e.room?.creationTime),
    p_participant: e.participant?.sid || null, p_identity: e.participant?.identity || null,
    p_joined: time(e.participant?.joinedAtMs, 1) ?? time(e.participant?.joinedAt),
  };
}
export type UsageRecord = NonNullable<ReturnType<typeof toRecord>>;

type Deps = { receive: (body: string, auth: string) => Promise<Incoming>; save: (record: UsageRecord) => Promise<boolean> };

/** Returns the HTTP status. A failed save answers 500 so that LiveKit sends the event again. */
export async function handleWebhook(body: string, auth: string | null, { receive, save }: Deps): Promise<number> {
  if (body.length > 100_000) return 413;
  if (!auth) return 401;
  let event: Incoming;
  try {
    event = await receive(body, auth);
  } catch {
    return 401;
  }
  const record = toRecord(event);
  if (!record) return 200;
  return (await save(record).catch(() => false)) ? 200 : 500;
}
