import type { MessageKey } from "@/lib/i18n/en";

export type Hidden = { meeting_id: string; hidden_at: string };

/** A cleared entry stays hidden until that meeting finishes again (a reused personal room). */
export function visibleMeetings<T extends { id: string; status: string; created_at: string; ended_at: string | null }>(meetings: T[], hidden: Hidden[]): T[] {
  const cleared = new Map(hidden.map((h) => [h.meeting_id, Date.parse(h.hidden_at)]));
  return meetings.filter((m) => {
    const at = cleared.get(m.id);
    if (at === undefined || (m.status !== "ended" && m.status !== "cancelled")) return true;
    return at < Date.parse(m.ended_at ?? m.created_at);
  });
}

export function resetError(message: string): MessageKey {
  if (message.includes("meeting_live")) return "code.live";
  if (message.includes("meeting_over")) return "code.over";
  if (message.includes("code_changed")) return "code.changed";
  if (message.includes("rate_limited")) return "auth.rateLimited";
  if (message.includes("privilege")) return "code.denied";
  return "auth.failed";
}
