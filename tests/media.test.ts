import { describe, expect, it } from "vitest";
import { messageSchema } from "../src/lib/meetings/chat";
import { allowedSources, moderationTargets } from "../src/lib/meetings/media";

describe("media permissions", () => {
  const locked = { allow_unmute: false, allow_screen_share: false };
  it("restricts participants", () => expect(allowedSources("participant", locked)).toEqual(["camera"]));
  it("never restricts moderators", () => {
    expect(allowedSources("host", locked)).toEqual(["camera", "microphone", "screen"]);
    expect(allowedSources("cohost", locked)).toEqual(["camera", "microphone", "screen"]);
  });
});

describe("webinar", () => {
  const open = { allow_unmute: true, allow_screen_share: true, webinar: true };
  it("viewers cannot publish anything", () => expect(allowedSources("participant", open)).toEqual([]));
  it("presenters and moderators can", () => {
    const locked = { allow_unmute: false, allow_screen_share: false, webinar: true };
    expect(allowedSources("participant", { ...locked, presenter: true })).toEqual(["camera", "microphone", "screen"]);
    expect(allowedSources("host", locked)).toEqual(["camera", "microphone", "screen"]);
  });
  it("ignores the presenter mark outside a webinar", () =>
    expect(allowedSources("participant", { allow_unmute: false, allow_screen_share: false, presenter: true })).toEqual(["camera"]));
});

describe("moderation", () => {
  const people = (["host", "cohost", "participant"] as const).map((role) => ({ user_id: role, role, status: "admitted" }));
  it("limits who can be muted", () => {
    expect(moderationTargets(people, "participant", "cohost")).toBeNull();
    expect(moderationTargets(people, "cohost", "host")).toBeNull();
    expect(moderationTargets(people, "host", "host")).toBeNull();
    expect(moderationTargets(people, "host", "cohost")).toEqual(["cohost"]);
    expect(moderationTargets(people, "cohost", null)).toEqual(["participant"]);
  });
  it("validates chat input", () => {
    const meeting = "11111111-1111-4111-8111-111111111111";
    expect(messageSchema.safeParse({ meeting, body: "  ", recipient: null, kind: "text" }).success).toBe(false);
    expect(messageSchema.safeParse({ meeting, body: "hi", recipient: null, kind: "text" }).success).toBe(true);
  });
});
