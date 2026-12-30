import { describe, expect, it } from "vitest";
import { summarise, usagePeriod } from "../src/lib/admin/usage";
import { addLine, maxCaption, trimCaption, type Line } from "../src/lib/meetings/captions";
import { parseSignal } from "../src/lib/meetings/signals";
import { clampZoom } from "../src/lib/meetings/zoom";

const room = "11111111-1111-4111-8111-111111111111";
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

describe("captions, zoom and usage", () => {
  it("replaces a speaker's unfinished line and keeps only the newest", () => {
    const line = (key: string, user: string, final: boolean): Line => ({ key, user, text: key, final, at: 0 });
    let lines = addLine([], line("a", "u1", false));
    lines = addLine(lines, line("b", "u2", false));
    lines = addLine(lines, line("c", "u1", true));
    expect(lines.map((l) => [l.key, l.text])).toEqual([["a", "c"], ["b", "b"]]);
    for (let i = 0; i < 9; i++) lines = addLine(lines, line(`n${i}`, "u3", true));
    expect(lines.length).toBe(4);
  });
  it("fits the longest caption, in any script, inside one message", () => {
    const text = trimCaption("字".repeat(1000));
    expect(text.length).toBe(maxCaption);
    const message = { v: 1, id: "x".repeat(36), room, seq: 1700000000000, type: "caption", text, final: false };
    expect(parseSignal(bytes(message), room)?.type).toBe("caption");
  });
  it("keeps zoom between the original size and four times", () => {
    expect(clampZoom(0.2)).toBe(1);
    expect(clampZoom(9)).toBe(4);
    expect(clampZoom(1.25)).toBe(1.25);
  });
  it("uses the calendar month in UTC and claims no remainder without a full figure", () => {
    const period = usagePeriod(new Date("2026-12-31T23:30:00Z"));
    expect(period.start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(period.reset.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(summarise({ livekitLimit: 5000, livekitUsed: 3, usageKnown: false }).remaining).toBeNull();
    expect(summarise({ livekitLimit: 5000, livekitUsed: 465, usageKnown: true }).remaining).toBe(4535);
  });
});
