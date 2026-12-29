import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { appClaims, managementClaims, signHms } from "../src/lib/video/hms-token";

// A made-up key for this test. No 100ms account is contacted.
const keys = { accessKey: "test-access", secret: "test-secret" };
const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());

describe("100ms tokens", () => {
  const token = signHms(keys, appClaims("room-1", "user-1", "guest"), 300, 1000);
  const [head, body, signature] = token.split(".");

  it("are signed with the app secret", () => {
    expect(signature).toBe(createHmac("sha256", "test-secret").update(`${head}.${body}`).digest("base64url"));
  });
  it("carry the documented claims and expire", () => {
    expect(read(head)).toEqual({ alg: "HS256", typ: "JWT" });
    const claims = read(body);
    expect([claims.access_key, claims.type, claims.version, claims.room_id, claims.user_id, claims.role]).toEqual(["test-access", "app", 2, "room-1", "user-1", "guest"]);
    expect([claims.iat, claims.nbf, claims.exp]).toEqual([1000, 1000, 1300]);
    expect(typeof claims.jti).toBe("string");
  });
  it("never contain the secret", () => {
    expect(Buffer.from(body, "base64url").toString().includes("test-secret")).toBe(false);
  });
  it("keep server tokens separate from participant tokens", () => {
    const claims = read(signHms(keys, managementClaims, 60, 1000).split(".")[1]);
    expect([claims.type, claims.room_id, claims.role]).toEqual(["management", undefined, undefined]);
  });
});
