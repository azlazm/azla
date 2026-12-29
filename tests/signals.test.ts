import { describe, expect, it } from "vitest";
import { mergeHands } from "../src/lib/meetings/hands";
import { allowedSignal, createDeduper, parseSignal, type Signal } from "../src/lib/meetings/signals";
import { percentile } from "../src/lib/perf";

const room = "11111111-1111-4111-8111-111111111111";
const user = "22222222-2222-4222-8222-222222222222";
const raise: Signal = { v: 1, id: "a", room, seq: 5, type: "raise_hand" };
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

describe("signals", () => {
  it("accepts only messages for this meeting", () => {
    expect(parseSignal(bytes(raise), room)?.type).toBe("raise_hand");
    expect(parseSignal(bytes(raise), user)).toBeNull();
    expect(parseSignal(bytes({ ...raise, type: "make_me_host" }), room)).toBeNull();
    expect(parseSignal(new TextEncoder().encode("{"), room)).toBeNull();
  });
  it("lets only moderators act on others", () => {
    const lower: Signal = { ...raise, type: "lower_hand", target: user };
    expect(allowedSignal(lower, "someone", "participant")).toBe(false);
    expect(allowedSignal(lower, user, "participant")).toBe(true);
    expect(allowedSignal({ ...raise, type: "clear_hands" }, "x", "participant")).toBe(false);
    expect(allowedSignal({ ...raise, type: "clear_hands" }, "x", "cohost")).toBe(true);
    expect(allowedSignal(raise, "x", undefined)).toBe(false);
  });
  it("ignores repeats and older messages", () => {
    const fresh = createDeduper();
    expect(fresh("x", raise)).toBe(true);
    expect(fresh("x", raise)).toBe(false);
    expect(fresh("x", { ...raise, type: "lower_hand", target: user, seq: 4 })).toBe(false);
    expect(fresh("y", raise)).toBe(true);
  });
});

describe("pending hands and timings", () => {
  const saved = [{ user_id: "a", raised_at: "2026-01-01T10:00:00Z" }];
  it("shows pending changes over saved ones", () => {
    expect(mergeHands(saved, { a: null })).toEqual([]);
    expect(mergeHands(saved, { b: { user_id: "b", raised_at: "2026-01-01T10:00:01Z" } }).map((h) => h.user_id)).toEqual(["a", "b"]);
    expect(mergeHands(saved, { a: { user_id: "a", raised_at: "2026-01-01T11:00:00Z" } })).toEqual(saved);
  });
  it("computes percentiles", () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([5, 1, 3, 2, 4], 95)).toBe(5);
    expect(percentile([], 50)).toBeNull();
  });
});
