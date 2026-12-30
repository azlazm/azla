import { createHash } from "node:crypto";
import { AccessToken, WebhookReceiver } from "livekit-server-sdk";
import { describe, expect, it } from "vitest";
import { handleWebhook } from "../src/lib/livekit-webhook";

// Uses LiveKit's own signing and verification with made-up keys. No server is contacted.
const key = "APItestkey", secret = "test-secret-that-is-long-enough-for-hmac-signing";
const body = JSON.stringify({ event: "participant_joined", id: "EV_1", createdAt: "1798600000", room: { sid: "RM_1", name: "r" }, participant: { sid: "PA_1", identity: "u1", joinedAt: "1798599950" } });

async function sign(text: string, withSecret = secret) {
  const token = new AccessToken(key, withSecret);
  token.sha256 = createHash("sha256").update(text).digest("base64");
  return token.toJwt();
}
const receiver = new WebhookReceiver(key, secret);
const deps = { receive: (b: string, a: string) => receiver.receive(b, a), save: async () => true };

describe("LiveKit signature", () => {
  it("accepts a correctly signed event", async () => {
    expect(await handleWebhook(body, await sign(body), deps)).toBe(200);
  });
  it("rejects a wrong secret, a changed body and a missing token", async () => {
    expect(await handleWebhook(body, await sign(body, "another-secret-that-is-also-long-enough"), deps)).toBe(401);
    expect(await handleWebhook(body.replace("u1", "u2"), await sign(body), deps)).toBe(401);
    expect(await handleWebhook(body, "nonsense", deps)).toBe(401);
  });
});
