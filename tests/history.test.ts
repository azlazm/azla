import { describe, expect, it } from "vitest";
import { resetError, visibleMeetings } from "../src/lib/meetings/history-logic";

const row = (id: string, status: string, ended_at: string | null) => ({ id, status, ended_at, created_at: "2026-01-01T00:00:00+00:00" });

describe("cleared history", () => {
  const rows = [row("a", "ended", "2026-01-02T00:00:00+00:00"), row("b", "ended", "2026-01-02T00:00:00+00:00"), row("c", "live", null)];
  const hidden = [{ meeting_id: "a", hidden_at: "2026-01-03T00:00:00+00:00" }, { meeting_id: "c", hidden_at: "2026-01-03T00:00:00+00:00" }];

  it("hides only cleared, finished meetings", () => {
    expect(visibleMeetings(rows, hidden).map((m) => m.id)).toEqual(["b", "c"]);
  });
  it("shows a room again once it finishes after being cleared", () => {
    expect(visibleMeetings([row("a", "ended", "2026-01-04T00:00:00+00:00")], hidden).map((m) => m.id)).toEqual(["a"]);
  });
  it("handles a cancelled meeting without an end time", () => {
    expect(visibleMeetings([row("a", "cancelled", null)], hidden).map((m) => m.id)).toEqual([]);
  });
});

describe("reset errors", () => {
  it("maps database errors to messages", () => {
    expect(resetError("meeting_live")).toBe("code.live");
    expect(resetError("code_changed")).toBe("code.changed");
    expect(resetError("insufficient_privilege")).toBe("code.denied");
    expect(resetError("boom")).toBe("auth.failed");
  });
});
