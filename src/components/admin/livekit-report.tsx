"use client";

import { useState } from "react";
import { monthEstimate, webhookStatus, type LiveKitReport } from "@/lib/admin/livekit-report";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { LocalTime } from "@/components/meetings/common";

/** Read-only report from LiveKit webhooks. It has no part in automatic failover. */
export function LiveKitUsageReport({ report, className }: { report: LiveKitReport | null; className: string }) {
  const { t, locale } = useI18n();
  const [now] = useState(() => Date.now());
  if (!report) return <section className={className}><h2 className="font-semibold">{t("hook.title")}</h2><p className="text-warning">{t("hook.needsUpdate")}</p></section>;
  const n = (value: number) => value.toLocaleString(locale);
  const length = (seconds: number) => { const m = Math.round(seconds / 60); return `${n(Math.floor(m / 60))}:${String(m % 60).padStart(2, "0")}`; };
  const month = monthEstimate(report);
  const about = `(${t("video.estimate")})`;
  const rows: [MessageKey, string][] = [
    ["hook.used", `${n(month.used)} ${about}${month.complete ? "" : ` · ${t("hook.partial")}`}`],
    ["hook.limit", n(report.limit)],
    ["usage.remaining", month.remaining === null ? t("usage.unknown") : `${n(month.remaining)} ${about}`],
    ["hook.sessions", n(report.sessions)],
    ["hook.total", length(report.totalSeconds)],
    ["hook.average", length(report.averageSeconds)],
    ["hook.people", n(report.averagePeople)],
  ];
  const table = (title: MessageKey, items: [string, number][]) => (
    <div className="grid content-start gap-1">
      <h3 className="font-semibold">{t(title)}</h3>
      {items.length === 0 ? <p className="text-muted-foreground">{t("video.noHistory")}</p> : (
        <ul className="max-h-60 divide-y divide-border overflow-y-auto">
          {items.map(([label, minutes]) => <li key={label} className="flex justify-between gap-3 py-1 tabular-nums"><span dir="ltr">{label}</span><span>{n(minutes)}</span></li>)}
        </ul>
      )}
    </div>
  );
  return (
    <section className={className}>
      <h2 className="font-semibold">{t("hook.title")}</h2>
      <p role="status">{t(webhookStatus(report.lastEventAt, now))}
        {report.lastEventAt && <> {t("hook.last")} <LocalTime value={report.lastEventAt} /></>}</p>
      <p className="text-xs text-muted-foreground">{t("hook.explain")}{report.activatedAt && <> {t("hook.since")} <LocalTime value={report.activatedAt} /></>}</p>
      <dl className="grid gap-1">
        {rows.map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt>{t(label)}</dt><dd className="text-end font-semibold">{value}</dd></div>)}
      </dl>
      {report.baseline !== null && <p className="text-xs text-muted-foreground">{t("usage.confirmed")}: {n(report.baseline)} + {n(report.afterBaseline)} {t("hook.afterward")}</p>}
      {report.incomplete > 0 && <p className="text-xs text-warning">{t("hook.incomplete")} {n(report.incomplete)}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {table("hook.daily", report.daily.map((d) => [d.day, d.minutes]))}
        {table("hook.monthly", report.monthly.map((m) => [m.month, m.minutes]))}
      </div>
    </section>
  );
}
