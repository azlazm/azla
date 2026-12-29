"use client";

import type { AccountState, AccountStatus } from "@/lib/appeals/schema";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { LocalTime } from "@/components/meetings/common";

export const statusTitle: Record<AccountState, MessageKey> = {
  active: "acct.title.active", under_review: "acct.title.under_review", suspended: "acct.title.suspended",
  banned: "acct.title.banned", deleted: "acct.title.deleted",
};
export const statusText: Record<AccountState, MessageKey> = {
  active: "acct.text.active", under_review: "acct.text.under_review", suspended: "acct.text.suspended",
  banned: "acct.text.banned", deleted: "acct.text.deleted",
};

/** Public reason, duration and effective date. Never the name of who decided, nor internal notes. */
export function StatusFacts({ status }: { status: AccountStatus }) {
  const { t } = useI18n();
  if (status.state === "active") return null;
  const facts: [MessageKey, React.ReactNode][] = [
    ["users.reason", status.reason || "–"],
    ["acct.duration", status.state === "under_review" ? t("acct.untilReviewed")
      : status.until ? <>{t("users.until")}: <LocalTime value={status.until} /></> : t("acct.indefinite")],
  ];
  if (status.since) facts.push(["acct.effective", <LocalTime key="since" value={status.since} />]);
  return (
    <dl className="grid gap-3 rounded-2xl border border-border p-4 text-start text-sm">
      {facts.map(([label, value]) => (
        <div key={label}><dt className="text-muted-foreground">{t(label)}</dt><dd className="whitespace-pre-line break-words font-medium">{value}</dd></div>
      ))}
    </dl>
  );
}
