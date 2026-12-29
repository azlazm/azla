import { describe, expect, it } from "vitest";
import { isOwnAttachment, isRestricted, validAttachment } from "../src/lib/appeals/schema";
import { toCsv } from "../src/lib/admin/csv";
import { endOfDay, formatDateTime } from "../src/lib/time";

const uid = "11111111-1111-1111-1111-111111111111";

describe("appeals", () => {
  it("restricts suspended, blocked and closed accounts only", () => {
    expect([isRestricted("suspended"), isRestricted("banned"), isRestricted("deleted")]).toEqual([true, true, true]);
    expect([isRestricted("active"), isRestricted("under_review")]).toEqual([false, false]);
  });
  it("checks attachment type and size", () => {
    expect(validAttachment({ type: "application/pdf", size: 100 })).toBe(true);
    expect(validAttachment({ type: "text/html", size: 100 })).toBe(false);
    expect(validAttachment({ type: "image/png", size: 5 * 1024 * 1024 + 1 })).toBe(false);
  });
  it("accepts only paths in the person's own folder", () => {
    expect(isOwnAttachment(`${uid}/${uid}.pdf`, uid)).toBe(true);
    expect(isOwnAttachment(`${uid}/../x.pdf`, uid)).toBe(false);
    expect(isOwnAttachment(`22222222-2222-2222-2222-222222222222/${uid}.pdf`, uid)).toBe(false);
  });
});

describe("time zones", () => {
  it("ends a day in Asia/Makassar, or in another zone across a clock change", () => {
    expect(endOfDay("2026-12-31")).toBe("2026-12-31T15:59:59.000Z");
    expect(endOfDay("2026-03-29", "Europe/London")).toBe("2026-03-29T22:59:59.000Z");
  });
  it("converts an instant once, into the zone asked for", () => {
    expect(formatDateTime("2026-12-28T02:38:00Z", "en-GB", "Asia/Makassar")).toContain("10:38");
    expect(formatDateTime("2026-12-28T02:38:00Z", "en-GB", "Asia/Jakarta")).toContain("09:38");
    expect(formatDateTime("2026-12-28T02:38:00Z", "en-GB", "Not/AZone")).toContain("10:38");
  });
  it("names the zone in CSV time columns", () => {
    expect(toCsv(["id", "approved_at"], [], "Asia/Makassar")).toBe("\ufeffid,approved_at (Asia/Makassar)\r\n");
  });
});
