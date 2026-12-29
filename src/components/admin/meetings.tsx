"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { closeMeeting } from "@/lib/admin/moderation";
import { meetingSorts, meetingStatuses, type AdminMeetingDetail, type AdminMeetingRow, type MeetingStatus } from "@/lib/admin/types";
import { useI18n } from "@/lib/i18n/provider";
import { FormMessage } from "@/components/auth/forms";
import { LocalTime, meetingTitle } from "@/components/meetings/common";
import { Button, buttonVariants } from "@/components/ui/button";
import { AdminShell } from "./shell";
import { Pager } from "./pager";

const control = "h-11 min-w-0 rounded-xl border border-border bg-background px-3";
const empty = "rounded-2xl border border-dashed border-border p-6 text-center text-muted-foreground";
const Time = ({ value }: { value: string | null }) => (value ? <LocalTime value={value} /> : <>–</>);

type Props = { result: { total: number; rows: AdminMeetingRow[] } | null; search: string; status: MeetingStatus | null; sort: string; page: number };

export function MeetingsView({ result, search, status, sort, page }: Props) {
  const { t } = useI18n();
  const href = (next: { status?: MeetingStatus | null; page?: number }) => {
    const q = new URLSearchParams();
    const state = next.status === undefined ? status : next.status;
    if (search) q.set("q", search);
    if (state) q.set("status", state);
    if (sort !== "newest") q.set("sort", sort);
    if (next.page && next.page > 1) q.set("page", String(next.page));
    return `/admin/meetings${q.size ? `?${q}` : ""}`;
  };
  return (
    <AdminShell current="meetings">
      <form action="/admin/meetings" className="flex flex-wrap items-center gap-2">
        <input name="q" type="search" defaultValue={search} maxLength={100} placeholder={t("moderation.search")} aria-label={t("moderation.search")} className={`${control} flex-1`} />
        {status && <input type="hidden" name="status" value={status} />}
        <select name="sort" defaultValue={sort} aria-label={t("moderation.sort")} className={control}>
          {meetingSorts.map((s) => <option key={s} value={s}>{t(`moderation.sort.${s}`)}</option>)}
        </select>
        <Button type="submit">{t("moderation.apply")}</Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {[null, ...meetingStatuses].map((s) => (
          <Link key={s ?? "all"} href={href({ status: s })} className={buttonVariants({ variant: status === s ? "default" : "outline" })}>{t(s ? `status.${s}` : "admin.all")}</Link>
        ))}
      </div>
      {!result ? <p role="alert" className="text-red-500">{t("auth.failed")}</p> : !result.rows.length ? <p className={empty}>{t("meeting.none")}</p> : (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {result.rows.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium">{meetingTitle(m.title, t)} <span className="ms-2 rounded-full border border-border px-2 py-0.5 text-xs">{t(`status.${m.status}`)}</span></p>
                <p className="break-words text-sm text-muted-foreground">{m.host} · {m.host_email} · <span className="font-mono">{m.code}</span></p>
                <dl className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                  <div className="flex gap-1"><dt>{t("moderation.participants")}:</dt><dd>{m.participants}</dd></div>
                  <div className="flex gap-1"><dt>{t("moderation.scheduledFor")}:</dt><dd><Time value={m.starts_at} /></dd></div>
                  <div className="flex gap-1"><dt>{t("moderation.startedAt")}:</dt><dd><Time value={m.started_at} /></dd></div>
                  <div className="flex gap-1"><dt>{t("meeting.waitingRoom")}:</dt><dd>{t(m.waiting_room ? "common.yes" : "common.no")}</dd></div>
                  <div className="flex gap-1"><dt>{t("moderation.createdAt")}:</dt><dd><Time value={m.created_at} /></dd></div>
                </dl>
              </div>
              <Link href={`/admin/meetings/${m.id}`} className={buttonVariants({ variant: "outline" })}>{t("moderation.monitor")}</Link>
            </li>
          ))}
        </ul>
      )}
      {result && <Pager page={page} total={result.total} href={(p) => href({ page: p })} />}
    </AdminShell>
  );
}

function CloseForm({ meeting, action }: { meeting: string; action: "end" | "cancel" }) {
  const { t } = useI18n();
  const [state, run, pending] = useActionState(closeMeeting, {});
  return (
    <form className="grid max-w-md gap-3 rounded-2xl border border-red-500 p-4" onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      if (window.confirm(t(action === "end" ? "moderation.confirmEnd" : "moderation.confirmCancel"))) startTransition(() => run(data));
    }}>
      <h2 className="font-semibold">{t(action === "end" ? "moderation.forceEnd" : "moderation.cancelMeeting")}</h2>
      <input type="hidden" name="meeting" value={meeting} />
      <input type="hidden" name="action" value={action} />
      <label className="grid gap-1 text-sm">{t("moderation.reason")}<input name="reason" minLength={3} maxLength={500} required className={control} /></label>
      <Button type="submit" disabled={pending} className="bg-red-600 text-white">{t(action === "end" ? "moderation.forceEnd" : "moderation.cancelMeeting")}</Button>
      <FormMessage state={state} />
    </form>
  );
}

export function MeetingDetailView({ meeting: m, connected }: { meeting: AdminMeetingDetail; connected: string[] | null }) {
  const { t } = useI18n();
  const facts = [
    ["moderation.creator", <>{m.host} · {m.host_email}</>], ["meeting.codeLabel", <span key="c" className="font-mono">{m.code}</span>],
    ["users.state", t(`status.${m.status}`)], ["moderation.participants", m.people.filter((p) => p.joined_at).length],
    ["moderation.connectedNow", connected === null ? t("admin.down") : connected.length],
    ["moderation.scheduledFor", <Time key="s" value={m.starts_at} />], ["moderation.startedAt", <Time key="b" value={m.started_at} />],
    ["moderation.endedAt", <Time key="e" value={m.ended_at} />], ["moderation.createdAt", <Time key="k" value={m.created_at} />],
    ["meeting.waitingRoom", t(m.waiting_room ? "common.yes" : "common.no")], ["moderation.locked", t(m.locked ? "common.yes" : "common.no")],
  ] as const;
  return (
    <AdminShell current="meetings">
      <Link href="/admin/meetings" className="text-sm underline underline-offset-4">{t("common.back")}</Link>
      <h1 className="break-words text-2xl font-bold">{meetingTitle(m.title, t)}</h1>
      <dl className="grid gap-3 sm:grid-cols-2">
        {facts.map(([label, value]) => <div key={label} className="rounded-2xl border border-border p-3"><dt className="text-xs text-muted-foreground">{t(label)}</dt><dd className="break-words">{value}</dd></div>)}
      </dl>
      <section className="grid gap-2">
        <h2 className="font-semibold">{t("meeting.people")}</h2>
        <ul className="divide-y divide-border rounded-2xl border border-border text-sm">
          {m.people.map((p) => (
            <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span>{p.name} <span className="text-xs text-muted-foreground">{t(`role.${p.role}`)} · {t(`moderation.admission.${p.status}`)}</span></span>
              {connected?.includes(p.user_id) && <span className="flex items-center gap-1 text-xs"><span aria-hidden className="size-2 rounded-full bg-green-500" />{t("room.connected")}</span>}
            </li>
          ))}
        </ul>
      </section>
      {m.status === "live" && <CloseForm meeting={m.id} action="end" />}
      {m.status === "scheduled" && <CloseForm meeting={m.id} action="cancel" />}
    </AdminShell>
  );
}
