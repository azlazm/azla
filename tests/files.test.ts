import { describe, expect, it } from "vitest";
import { toCsv, toIcs } from "../src/lib/meetings/files";

describe("downloads", () => {
  it("neutralises spreadsheet formulas and escapes quotes", () => {
    expect(toCsv([["=1+1", 'a "b"']])).toBe('\uFEFF"\'=1+1","a ""b"""');
  });
  it("builds a calendar event", () => {
    const ics = toIcs({ id: "x", title: "A, B", start: "2027-01-04T01:00:00Z", minutes: 90, url: "https://example.com/m/x" });
    expect(ics).toContain("DTSTART:20270104T010000Z");
    expect(ics).toContain("DTEND:20270104T023000Z");
    expect(ics).toContain("SUMMARY:A\\, B");
  });
});
