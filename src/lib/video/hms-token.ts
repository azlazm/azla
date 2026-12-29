import { createHmac, randomUUID } from "node:crypto";

// HS256 tokens as 100ms documents them. Server only: the secret must never reach a browser.
export type HmsKeys = { accessKey: string; secret: string };

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

export function signHms(keys: HmsKeys, claims: Record<string, unknown>, ttlSeconds: number, now = Math.floor(Date.now() / 1000)) {
  const data = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ access_key: keys.accessKey, version: 2, iat: now, nbf: now, exp: now + ttlSeconds, jti: randomUUID(), ...claims })}`;
  return `${data}.${createHmac("sha256", keys.secret).update(data).digest("base64url")}`;
}

/** Lets one person join one room with one role. */
export const appClaims = (roomId: string, userId: string, role: "host" | "guest") => ({ type: "app", room_id: roomId, user_id: userId, role });
/** For server-to-server calls. Never sent to a browser. */
export const managementClaims = { type: "management" };
