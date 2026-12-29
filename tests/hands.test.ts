import { describe, expect, it } from "vitest";
import { handKey, handRank, sortHands } from "../src/lib/meetings/hands";

describe("raised hands", () => {
  const late = { user_id: "a", raised_at: "2026-01-01T10:00:05Z" };
  const early = { user_id: "b", raised_at: "2026-01-01T10:00:01Z" };
  it("queues first in, first out", () => expect(sortHands([late, early]).map((h) => h.user_id)).toEqual(["b", "a"]));
  it("gives the place in the queue", () => expect(handRank(sortHands([late, early]), "a")).toBe(1));
  it("treats a raise after lowering as new", () => expect(handKey(early) === handKey({ ...early, raised_at: late.raised_at })).toBe(false));
});
