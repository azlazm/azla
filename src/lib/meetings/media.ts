export type Role = "host" | "cohost" | "participant";
export type MediaRules = { allow_unmute: boolean; allow_screen_share: boolean; webinar?: boolean; presenter?: boolean };
export type Source = "camera" | "microphone" | "screen";

/** In webinar mode an ordinary participant only watches and listens. */
export function isViewer(role: Role, rules: MediaRules): boolean {
  return role === "participant" && !!rules.webinar && !rules.presenter;
}

/** What a participant may publish. Moderators and webinar presenters are never restricted. */
export function allowedSources(role: Role, rules: MediaRules): Source[] {
  if (isViewer(role, rules)) return [];
  const moderator = role !== "participant" || (!!rules.webinar && !!rules.presenter);
  const sources: Source[] = ["camera"];
  if (moderator || rules.allow_unmute) sources.push("microphone");
  if (moderator || rules.allow_screen_share) sources.push("screen");
  return sources;
}

export type ModerationAction = "mute" | "stopVideo";
type Member = { user_id: string; role: Role; status: string };

/** Who a moderator may act on. `target` null means all ordinary participants. Returns null when not allowed. */
export function moderationTargets(people: Member[], actor: string, target: string | null): string[] | null {
  const admitted = people.filter((p) => p.status === "admitted");
  const me = admitted.find((p) => p.user_id === actor);
  if (!me || me.role === "participant") return null;
  if (target === null) return admitted.filter((p) => p.role === "participant").map((p) => p.user_id);
  const other = admitted.find((p) => p.user_id === target);
  if (!other || other.user_id === actor || other.role === "host" || (other.role === "cohost" && me.role !== "host")) return null;
  return [other.user_id];
}
