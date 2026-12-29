"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { reviewReport } from "@/lib/admin/moderation";
import { periods, reportStatuses, type Analytics, type Period, type ReportStatus, type UserReport } from "@/lib/admin/types";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { FormMessage } from "@/components/auth/forms";
import { LocalTime } from "@/components/meetings/common";
import { Button, buttonVariants } from "@/components/ui/button";
import { AdminShell } from "./shell";
import { Pager } from "./pager";

const card = "rounded-2xl border border-border p-4";
const control = "h-11 min-w-0 rounded-xl border border-border bg-background px-3";

function Chart({ title, points, format }: { title: string; points: { from: string; value: number }[]; format: (n: number) => string }) {
  const { t, locale } = useI18n();
  const peak = Math.max(1, ...points.map((p) => p.value));
  const total = points.reduce((sum, p) => sum + p.value, 0);
  // Bucket dates are calendar days in the reporting time zone, so they are shown without conversion.
  const day = (from: string) => new Date(`${from}T00:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" });
  return (
    <figure className={card}>
      <figcaption className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{title}</span><span className="text-sm text-muted-foreground">{t("analytics.total")}: {format(total)}</span></figcaption>
      {total === 0 ? <p className="grid h-32 place-items-center text-sm text-muted-foreground">{t("analytics.noData")}</p> : (
        <ul dir="ltr" className="mt-3 flex h-32 items-end gap-px">
          {points.map((p) => (
            <li key={p.from} title={`${day(p.from)}: ${format(p.value)}`} className="flex h-full min-w-0 flex-1 items-end">
              <span aria-hidden className="w-full rounded-t bg-foreground" style={{ height: `${(p.value / peak) * 100}%` }} />
              <span className="sr-only">{day(p.from)}: {format(p.value)}</span>
            </li>
          ))}
        </ul>
      )}
      {points.length > 0 && <p dir="ltr" className="mt-1 flex justify-between text-xs text-muted-foreground"><span>{day(points[0].from)}</span><span>{day(points[points.length - 1].from)}</span></p>}
    </figure>
  );
}

function ExportForm({ superAdmin }: { superAdmin: boolean }) {
  const { t } = useI18n();
  return (
    <form action="/api/admin/export" method="get" target="_blank" className={`${card} grid gap-3`}>
      <h2 className="font-semibold">{t("analytics.export")}</h2>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="grid gap-1">{t("analytics.data")}
          <select name="type" className={control}>
            {superAdmin && <option value="payments">{t("analytics.payments")}</option>}
            <option value="meetings">{t("admin.meetings")}</option>
            <option value="users">{t("admin.users")}</option>
          </select>
        </label>
        <label className="grid gap-1">{t("analytics.from")}<input type="date" name="from" required className={control} /></label>
        <label className="grid gap-1">{t("analytics.to")}<input type="date" name="to" required className={control} /></label>
        <Button type="submit">{t("analytics.download")}</Button>
      </div>
    </form>
  );
}

function Report({ report: r }: { report: UserReport }) {
  const { t } = useI18n();
  const [state, run, pending] = useActionState(reviewReport, {});
  return (
    <li className={`${card} grid gap-2 text-sm`}>
      <p className="font-semibold">#{r.id} · {t(`userReport.reason.${r.reason}`)} · {t(`userReport.status.${r.status}`)}</p>
      <p className="text-muted-foreground">
        {t("userReport.reporter")}: {r.reporter ?? "–"} · {t("userReport.person")}: {r.reported ?? (r.reported_user_id ? "–" : t("userReport.wholeMeeting"))} · <LocalTime value={r.created_at} />
      </p>
      {r.meeting_id && <Link href={`/admin/meetings/${r.meeting_id}`} className="justify-self-start underline underline-offset-4">{r.meeting}</Link>}
      {r.reported_user_id && <Link href={`/admin/users/${r.reported_user_id}`} className="justify-self-start underline underline-offset-4">{t("admin.users")}: {r.reported}</Link>}
      <p className="whitespace-pre-line break-words">{r.description}</p>
      {r.reviewed_at && <p className="text-muted-foreground">{t("userReport.reviewedBy")} {r.reviewer ?? "–"} · <LocalTime value={r.reviewed_at} /></p>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => run(data)); }}>
        <input type="hidden" name="id" value={r.id} />
        <label className="grid flex-1 gap-1">{t("userReport.notes")}<input name="notes" defaultValue={r.admin_notes ?? ""} minLength={3} maxLength={1000} required className={control} /></label>
        <label className="grid gap-1">{t("users.state")}
          <select name="status" defaultValue={r.status === "pending" ? "resolved" : r.status} className={control}>
            {reportStatuses.map((s) => <option key={s} value={s}>{t(`userReport.status.${s}`)}</option>)}
          </select>
        </label>
        <Button type="submit" disabled={pending}>{t("account.save")}</Button>
      </form>
      <FormMessage state={state} />
    </li>
  );
}

type Props = {
  analytics: Analytics | null; period: Period; status: ReportStatus; page: number;
  reports: { total: number; rows: UserReport[] } | null; superAdmin: boolean;
};

export function ReportsView({ analytics: a, period, status, page, reports, superAdmin }: Props) {
  const { t, locale } = useI18n();
  const number = (n: number) => n.toLocaleString(locale);
  const money = (amount: number, currency: string) => new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  const cards: [MessageKey, string][] = a ? [
    ["admin.stat.users", number(a.users)], ["admin.stat.premium", number(a.premium)], ["analytics.approved", number(a.approved)],
    ["analytics.revenue", a.revenue.length ? a.revenue.map((r) => money(r.amount, r.currency)).join(" · ") : money(0, a.currency)],
    ["analytics.today", number(a.today)], ["analytics.week", number(a.week)], ["analytics.month", number(a.month)],
  ] : [];
  const series = (key: "meetings" | "users" | "premium" | "revenue") => (a?.series ?? []).map((s) => ({ from: s.from, value: s[key] }));
  const href = (next: { period?: Period; status?: ReportStatus; page?: number }) =>
    `/admin/reports?period=${next.period ?? period}&status=${next.status ?? status}&page=${next.page ?? 1}`;
  return (
    <AdminShell current="reports">
      {!a ? <p role="alert" className="text-red-500">{t("auth.failed")}</p> : (
        <>
          <p className="text-sm text-muted-foreground">{t("analytics.timezone")}: {a.tz}</p>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {cards.map(([label, value]) => <div key={label} className={card}><p className="text-xs text-muted-foreground">{t(label)}</p><p className="mt-1 break-words text-2xl font-bold">{value}</p></div>)}
          </section>
          <div className="flex flex-wrap gap-2">
            {periods.map((p) => <Link key={p} href={href({ period: p, page })} scroll={false} className={buttonVariants({ variant: period === p ? "default" : "outline" })}>{t(`analytics.period.${p}`)}</Link>)}
          </div>
          <section className="grid gap-3 lg:grid-cols-2">
            <Chart title={t("analytics.meetingActivity")} points={series("meetings")} format={number} />
            <Chart title={t("admin.signups")} points={series("users")} format={number} />
            <Chart title={t("analytics.premiumTrend")} points={series("premium")} format={number} />
            <Chart title={`${t("analytics.revenueTrend")} (${a.currency})`} points={series("revenue")} format={(n) => money(n, a.currency)} />
          </section>
        </>
      )}
      <ExportForm superAdmin={superAdmin} />
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">{t("userReport.list")}</h2>
        <div className="flex flex-wrap gap-2">
          {reportStatuses.map((s) => <Link key={s} href={href({ status: s })} scroll={false} className={buttonVariants({ variant: status === s ? "default" : "outline" })}>{t(`userReport.status.${s}`)}</Link>)}
        </div>
        {!reports ? <p role="alert" className="text-red-500">{t("auth.failed")}</p>
          : !reports.rows.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-muted-foreground">{t("userReport.none")}</p>
          : <ul className="grid gap-3">{reports.rows.map((r) => <Report key={`${r.id}-${r.status}`} report={r} />)}</ul>}
        {reports && <Pager page={page} total={reports.total} href={(p) => href({ page: p })} />}
      </section>
    </AdminShell>
  );
}
