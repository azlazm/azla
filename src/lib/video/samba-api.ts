// Digital Samba REST client (backup provider). Server use only: the developer key must never reach a browser.
// Not yet wired into meetings.
export type SambaConfig = { teamId: string; developerKey: string; subdomain: string };

export const sambaVariables = ["DIGITAL_SAMBA_TEAM_ID", "DIGITAL_SAMBA_DEVELOPER_KEY", "DIGITAL_SAMBA_SUBDOMAIN"] as const;

export function sambaConfig(env: Record<string, string | undefined>): SambaConfig | null {
  const [teamId, developerKey, subdomain] = sambaVariables.map((name) => env[name]?.trim());
  return teamId && developerKey && subdomain ? { teamId, developerKey, subdomain } : null;
}

const headers = (config: SambaConfig) => ({
  Authorization: `Basic ${Buffer.from(`${config.teamId}:${config.developerKey}`).toString("base64")}`,
  "Content-Type": "application/json",
  Accept: "application/json",
});

async function call(config: SambaConfig, path: string, body: object, send: typeof fetch): Promise<Record<string, unknown>> {
  const response = await send(`https://api.digitalsamba.com/api/v1${path}`, {
    method: "POST",
    headers: headers(config),
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  // The status only: an error body could echo request details into logs.
  if (!response.ok) throw new Error(`Digital Samba ${response.status}`);
  return response.json();
}

const text = (value: unknown) => {
  if (typeof value !== "string" || !value) throw new Error("Digital Samba: unexpected response");
  return value;
};

/** A private room, so that nobody can enter without a token issued by AZLA. */
export async function createSambaRoom(config: SambaConfig, meeting: string, capacity: number, send: typeof fetch = fetch) {
  const room = await call(config, "/rooms", { privacy: "private", external_id: meeting, max_participants: capacity }, send);
  return { id: text(room.id), url: text(room.room_url) };
}

/** Deleting a room removes everyone in it and makes its links useless. A room already gone is fine. */
export async function deleteSambaRoom(config: SambaConfig, room: string, send: typeof fetch = fetch) {
  const response = await send(`https://api.digitalsamba.com/api/v1/rooms/${encodeURIComponent(room)}`, {
    method: "DELETE", headers: headers(config), cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok && response.status !== 404) throw new Error(`Digital Samba ${response.status}`);
}

/** A join link for one admitted person. The caller checks maintenance, admission and Premium first. */
export async function createSambaToken(
  config: SambaConfig,
  room: string,
  person: { id: string; name: string; role?: string },
  minutes: number,
  send: typeof fetch = fetch,
) {
  const result = await call(config, `/rooms/${encodeURIComponent(room)}/token`, { ud: person.id, u: person.name, role: person.role, exp: minutes }, send);
  return { token: text(result.token), link: text(result.link) };
}
