import { describe, expect, it } from "vitest";
import { describeNotification, type Notification } from "../src/lib/notifications/describe";

const t = (key: string) => key;
const notice = (message: string | null, active: boolean): Notification =>
  ({ id: "1", kind: "maintenance", title: null, message, link: null, payload: { active }, read_at: null, created_at: "2026-12-30T00:00:00Z" });

describe("maintenance notice", () => {
  it("uses the standard text when the administrator wrote nothing", () => {
    expect(describeNotification(notice(null, true), t, "en")).toEqual({ title: "maint.title", body: "notify.maintenanceBody" });
  });
  it("shows the administrator's wording when there is one", () => {
    expect(describeNotification(notice("Back at 10:00", true), t, "en").body).toBe("Back at 10:00");
  });
  it("says so once maintenance is over", () => {
    expect(describeNotification(notice(null, false), t, "en")).toEqual({ title: "notify.maintenanceDone", body: "" });
  });
});
