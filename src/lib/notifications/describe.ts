import type { MessageKey } from "@/lib/i18n/en";
import { formatDateTime } from "../time";
import { rupiah } from "../premium/money";

export type Notification = {
  id: string; kind: string; title: string | null; message: string | null; link: string | null;
  payload: { title?: string; host?: string; starts_at?: string; plan?: string; amount?: number; state?: string; active?: boolean };
  read_at: string | null; created_at: string;
};

const titles: Record<string, MessageKey> = {
  meeting_reminder: "notify.reminder", meeting_invite: "notify.invite", payment_approved: "notify.paymentApproved",
  payment_rejected: "notify.paymentRejected", meeting_force_ended: "notify.meetingEnded", meeting_cancelled: "notify.meetingCancelled",
  appeal_under_review: "notify.appealReview", appeal_approved: "notify.appealApproved", appeal_rejected: "notify.appealRejected",
};
const accountTitles: Record<string, MessageKey> = {
  active: "acct.title.active", under_review: "acct.title.under_review", suspended: "acct.title.suspended", banned: "acct.title.banned", deleted: "acct.title.deleted",
};
const plans: Record<string, MessageKey> = { monthly: "premium.plan.monthly", yearly: "premium.year", lifetime: "premium.lifetime" };

/** Only paths inside the app are ever followed. */
export const safeLink = (link: string | null) => (link && /^\/(?![/\\])/.test(link) ? link : null);

/** System notifications are written in the reader's current language; announcements stay as the administrator wrote them. */
export function describeNotification(n: Notification, t: (key: MessageKey) => string, locale: string) {
  if (n.kind === "announcement") return { title: n.title ?? t("notify.announcement"), body: n.message ?? "" };
  const p = n.payload ?? {};
  if (n.kind === "maintenance") {
    // The administrator's own wording wins; without it, the standard text in the reader's language.
    return p.active === false ? { title: t("notify.maintenanceDone"), body: "" }
      : { title: t("maint.title"), body: n.message || t("notify.maintenanceBody") };
  }
  const when = p.starts_at ? formatDateTime(p.starts_at, locale) : "";
  const plan = p.plan && plans[p.plan] ? t(plans[p.plan]) : "";
  const amount = typeof p.amount === "number" ? rupiah(p.amount, locale) : "";
  const key = n.kind === "account_status" ? accountTitles[p.state ?? ""] : titles[n.kind];
  return { title: t(key ?? "notify.generic"), body: [p.title, p.host, when, plan, amount].filter(Boolean).join(" · ") };
}
