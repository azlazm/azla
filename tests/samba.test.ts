import { describe, expect, it } from "vitest";
import { createSambaRoom, createSambaToken, deleteSambaRoom, sambaConfig } from "../src/lib/video/samba-api";

// Made-up values and a stand-in for fetch. No Digital Samba account is contacted.
const config = { teamId: "team", developerKey: "test-key", subdomain: "demo" };
const fake = (status: number, body: unknown) => {
  const calls: { url: string; init: RequestInit }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return { ok: status < 300, status, json: async () => body };
  }) as unknown as typeof fetch;
  return { calls, send };
};
const failure = (work: Promise<unknown>) => work.then(() => "no error", (error: Error) => error.message);

describe("Digital Samba client", () => {
  it("is off unless all three variables are set", () => {
    expect(sambaConfig({ DIGITAL_SAMBA_TEAM_ID: "a", DIGITAL_SAMBA_DEVELOPER_KEY: "b" })).toBeNull();
  });
  it("creates a private room", async () => {
    const { calls, send } = fake(201, { id: "r1", room_url: "https://demo.digitalsamba.com/r1" });
    expect((await createSambaRoom(config, "m1", 100, send)).id).toBe("r1");
    expect(calls[0].url).toBe("https://api.digitalsamba.com/api/v1/rooms");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ privacy: "private", external_id: "m1", max_participants: 100 });
  });
  it("asks for an expiring token for one person", async () => {
    const { calls, send } = fake(200, { token: "t", link: "https://demo.digitalsamba.com/r1?token=t" });
    expect((await createSambaToken(config, "r1", { id: "u1", name: "Ana" }, 120, send)).token).toBe("t");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ ud: "u1", u: "Ana", exp: 120 });
  });
  it("reports failures without the key", async () => {
    expect(await failure(createSambaRoom(config, "m1", 100, fake(401, {}).send))).toBe("Digital Samba 401");
    expect(await failure(createSambaRoom(config, "m1", 100, fake(200, {}).send))).toBe("Digital Samba: unexpected response");
  });
  it("deletes a room and accepts one that is already gone", async () => {
    const { calls, send } = fake(204, null);
    await deleteSambaRoom(config, "r1", send);
    expect([calls[0].init.method, calls[0].url]).toEqual(["DELETE", "https://api.digitalsamba.com/api/v1/rooms/r1"]);
    expect(await failure(deleteSambaRoom(config, "r1", fake(404, {}).send))).toBe("no error");
    expect(await failure(deleteSambaRoom(config, "r1", fake(500, {}).send))).toBe("Digital Samba 500");
  });
});
