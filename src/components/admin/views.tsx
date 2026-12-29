"use client";

import { FALLBACK_ZONE } from "@/lib/time";
import Link from "next/link";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { auditActions, type AuditRow, type Stats } from "@/lib/admin/types";
import { LocalTime } from "@/components/meetings/common";
import { buttonVariants } from "@/components/ui/button";
import { AdminShell } from "./shell";

function AuditTable({ rows }: { rows: AuditRow[] }) {
  const { t } = useI18n();
  if (!rows.length) return <p className="rounded-2xl border border-dashed border-border p-6 text-center text-muted-foreground">{t("admin.noEvents")}</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-border">
      <table className="w-full text-start text-sm">
        <thead className="text-muted-foreground">
          <tr>{(["admin.time", "admin.action", "admin.target", "admin.result", "admin.ip"] as const).map((k) => <th key={k} className="p-3 font-medium">{t(k)}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-border">
              <td className="whitespace-nowrap p-3"><LocalTime value={r.at} /></td>
              <td className="p-3">{t(`audit.${r.action}` as MessageKey)}</td>
              <td className="p-3">{r.target}</td>
              <td className={`p-3 ${r.result === "failure" ? "text-red-500" : ""}`}>{t(`admin.${r.result}`)}</td>
              <td className="p-3 font-mono text-xs">{r.ip}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Health = { database: boolean; video: { rooms: number; connections: number } | null };

export function DashboardView({ stats, health, recent }: { stats: Stats | null; health: Health; recent: AuditRow[] }) {
  const { t } = useI18n();
  const cards: [MessageKey, number | undefined][] = [
    ["admin.stat.users", stats?.users], ["admin.stat.active", stats?.active_30d], ["admin.stat.live", stats?.live],
    ["admin.stat.scheduled", stats?.scheduled], ["admin.stat.ended", stats?.ended], ["admin.stat.participants", stats?.participants],
    ["admin.stat.connections", health.video?.connections], ["admin.stat.failures", stats?.failed_logins_24h],
    ["admin.stat.suspended", stats?.suspended], ["admin.stat.deleted", stats?.deleted], ["admin.stat.premium", stats?.premium],
  ];
  const peak = Math.max(1, ...(stats?.signups.map((s) => s.count) ?? []));
  const status = (label: MessageKey, ok: boolean) => <li className="flex justify-between gap-3"><span>{t(label)}</span><span className={ok ? "" : "text-red-500"}>{t(ok ? "admin.ok" : "admin.down")}</span></li>;
  return (
    <AdminShell current="dashboard">
      {!stats && <p role="alert" className="text-red-500">{t("auth.failed")}</p>}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-border p-4"><p className="text-xs text-muted-foreground">{t(label)}</p><p className="mt-1 text-3xl font-bold">{value ?? "–"}</p></div>
        ))}
      </section>
      <section className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="rounded-2xl border border-border p-4">
          <h2 className="font-semibold">{t("admin.signups")} <span className="text-sm font-normal text-muted-foreground">({FALLBACK_ZONE})</span></h2>
          <ul className="mt-4 flex h-40 items-end gap-1">
            {stats?.signups.map((s) => (
              <li key={s.day} title={`${s.day}: ${s.count}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 text-xs">
                <span>{s.count || ""}</span>
                <span className="w-full rounded-t bg-foreground" style={{ height: `${(s.count / peak) * 70}%` }} />
                <span className="text-muted-foreground">{s.day.slice(8)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-border p-4">
          <h2 className="font-semibold">{t("admin.health")}</h2>
          <ul className="mt-4 grid gap-2 text-sm">{status("admin.database", health.database)}{status("admin.videoServer", health.video !== null)}</ul>
        </div>
      </section>
      <section className="grid gap-3"><h2 className="font-semibold">{t("admin.recent")}</h2><AuditTable rows={recent} /></section>
    </AdminShell>
  );
}

export function AuditView({ rows, action }: { rows: AuditRow[]; action: string | null }) {
  const { t } = useI18n();
  const filter = (value: string | null, label: string) => (
    <Link key={label} href={value ? `/admin/audit-logs?action=${value}` : "/admin/audit-logs"} className={buttonVariants({ variant: action === value ? "default" : "outline" })}>{label}</Link>
  );
  return (
    <AdminShell current="audit-logs">
      <div className="flex flex-wrap gap-2">{filter(null, t("admin.all"))}{auditActions.map((a) => filter(a, t(`audit.${a}`)))}</div>
      <AuditTable rows={rows} />
    </AdminShell>
  );
}
