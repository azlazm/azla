import { describe, expect, it } from "vitest";
import { roomIsFull } from "../src/lib/meetings/capacity";
import { accessSchema, inviteSchema } from "../src/lib/meetings/invite-schema";

const meeting = "00000000-0000-4000-8000-000000000001";

describe("participant capacity", () => {
  it("keeps a seat for the host and ignores reconnects", () => {
    expect(roomIsFull(["a"], "b", "h", 3)).toBe(false);
    expect(roomIsFull(["a", "b"], "c", "h", 3)).toBe(true);
    expect(roomIsFull(["a", "b"], "h", "h", 3)).toBe(false);
    expect(roomIsFull(["h", "a", "b"], "c", "h", 3)).toBe(true);
    expect(roomIsFull(["h", "a", "b"], "b", "h", 3)).toBe(false);
  });
});

describe("invitation forms", () => {
  it("accept only the listed limits, or unlimited", () => {
    const form = { meeting, label: "", maxUses: "", hours: "" };
    expect(inviteSchema.safeParse(form).success).toBe(true);
    expect(inviteSchema.safeParse({ ...form, maxUses: "500" }).success).toBe(true);
    expect(inviteSchema.safeParse({ ...form, maxUses: "7" }).success).toBe(false);
    expect(inviteSchema.safeParse({ ...form, hours: "9999" }).success).toBe(false);
    expect(accessSchema.safeParse({ meeting, max: "1" }).success).toBe(false);
    expect(accessSchema.safeParse({ meeting, max: "" }).success).toBe(true);
  });
});
