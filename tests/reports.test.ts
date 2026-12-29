import { describe, expect, it } from "vitest";
import { exportColumns, isExportType, toCsv } from "../src/lib/admin/csv";
import { describeNotification, safeLink, type Notification } from "../src/lib/notifications/describe";

const base: Notification = { id: "1", kind: "meeting_reminder", title: null, message: null, link: "/m/abc", payload: { title: "Class" }, read_at: null, created_at: "2026-01-01T00:00:00Z" };

describe("CSV export", () => {
  it("escapes commas, quotes and line breaks and starts with a byte order mark", () => {
    expect(toCsv(["a", "b"], [{ a: 'x,"y"', b: "1\n2" }])).toBe('\ufeffa,b\r\n"x,""y""","1\n2"\r\n');
  });
  it("disarms spreadsheet formulas but leaves numbers alone", () => {
    expect(toCsv(["a", "b"], [{ a: "=1+1", b: -5 }])).toBe("\ufeffa,b\r\n'=1+1,-5\r\n");
  });
  it("offers only the three known exports", () => {
    expect(isExportType("payments")).toBe(true);
    expect(isExportType("toString")).toBe(false);
    expect(Object.keys(exportColumns).length).toBe(3);
  });
});

describe("notifications", () => {
  it("translates system notifications and keeps announcements as written", () => {
    const t = (key: string) => `[${key}]`;
    expect(describeNotification(base, t, "en").title).toBe("[notify.reminder]");
    expect(describeNotification({ ...base, kind: "announcement", title: "Halo", message: "Teks" }, t, "en").body).toBe("Teks");
    expect(describeNotification({ ...base, kind: "unknown_kind" }, t, "en").title).toBe("[notify.generic]");
  });
  it("follows only links inside the app", () => {
    expect(safeLink("/premium/history")).toBe("/premium/history");
    expect(safeLink("//evil.example")).toBeNull();
    expect(safeLink("/\\evil.example")).toBeNull();
    expect(safeLink("https://evil.example")).toBeNull();
  });
});
