import { describe, expect, it } from "vitest";
import { monthEstimate, webhookStatus, type LiveKitReport } from "../src/lib/admin/livekit-report";
import { handleWebhook, toRecord, type Incoming, type UsageRecord } from "../src/lib/livekit-webhook";

const joined: Incoming = {
  event: "participant_joined", id: "EV_1", createdAt: 1798600000n,
  room: { sid: "RM_1", creationTime: 1798599900n }, participant: { sid: "PA_1", identity: "u1", joinedAt: 1798599950n },
};

describe("LiveKit webhook", () => {
  it("keeps the times and identifiers in UTC", () => {
    const record = toRecord(joined);
    expect(record?.p_joined).toBe("2026-12-30T03:05:50.000Z");
    expect(record?.p_room).toBe("RM_1");
    expect(toRecord({ ...joined, event: "track_published" })).toBeNull();
  });
  it("saves nothing without a valid signature, and asks for a retry when saving fails", async () => {
    const saved: UsageRecord[] = [];
    const good = { receive: async () => joined, save: async (r: UsageRecord) => { saved.push(r); return true; } };
    const forged = { ...good, receive: async () => { throw new Error("bad signature"); } };
    expect(await handleWebhook("{}", null, good)).toBe(401);
    expect(await handleWebhook("{}", "token", forged)).toBe(401);
    expect(await handleWebhook("x".repeat(100001), "token", good)).toBe(413);
    expect(saved.length).toBe(0);
    expect(await handleWebhook("{}", "token", good)).toBe(200);
    expect(await handleWebhook("{}", "token", { ...good, save: async () => false })).toBe(500);
    expect(saved.length).toBe(1);
  });
  it("claims a remainder only when the whole month is covered", () => {
    const report = { limit: 5000, monthMinutes: 30, baseline: null, afterBaseline: 0, coversMonth: false } as LiveKitReport;
    expect(monthEstimate(report).remaining).toBeNull();
    expect(monthEstimate({ ...report, baseline: 465, afterBaseline: 10 }).remaining).toBe(4525);
    expect(monthEstimate({ ...report, coversMonth: true }).remaining).toBe(4970);
    expect(webhookStatus(null, 0)).toBe("hook.never");
  });
});
