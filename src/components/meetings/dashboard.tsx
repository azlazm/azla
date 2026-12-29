"use client";

import { deviceZone } from "@/lib/time";
import Link from "next/link";
import { startTransition, useActionState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { CalendarPlus, History, Video } from "lucide-react";
import { InstallBanner } from "@/components/pwa/install";
import { Calendar } from "./calendar";
import { useI18n } from "@/lib/i18n/provider";
import { useMaintenance } from "@/lib/maintenance/use-maintenance";
import type { MessageKey } from "@/lib/i18n/en";
import { useAccountStatus } from "@/components/account/use-status";
import { createMeeting, openByCode, startPersonal } from "@/lib/meetings/actions";
import type { MeetingRow } from "@/lib/meetings/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/auth/forms";
import { Logo } from "@/components/site-header";
import { NotificationCenter } from "@/components/notifications/center";
import { CopyButton, LocalTime, meetingTitle } from "./common";
import { ClearButton, DeleteButton, NoticeBar, ResetCodeButton, useNotice, type Notice } from "./history-actions";

export function JoinForm() {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(openByCode, {});
  return (
    <form action={action} className="grid max-w-md gap-3">
      <Field label={t("meeting.codeLabel")} name="code" placeholder="abc-defg-hjk" autoComplete="off" required />
      <FormMessage state={state} />
      <Button type="submit" variant="outline" disabled={pending}>{t("hero.join")}</Button>
    </form>
  );
}

export function ScheduleForm({ instant }: { instant?: boolean }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(createMeeting, {});
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!instant) {
      const when = new Date(String(data.get("when")));
      if (!Number.isNaN(when.getTime())) data.set("startsAt", when.toISOString());
      data.set("timezone", deviceZone());
    }
    startTransition(() => action(data));
  }
  return (
    <form method="post" onSubmit={submit} className="grid max-w-md gap-4">
      <Field label={t("meeting.titleLabel")} name="title" maxLength={120} required />
      {!instant && (
        <>
          <Field label={t("meeting.when")} name="when" type="datetime-local" required />
          <ZoneHint />
          <Field label={t("meeting.duration")} name="duration" type="number" min={5} max={1440} defaultValue={60} required />
        </>
      )}
      <Field label={t("meeting.passwordOptional")} name="password" type="text" minLength={4} maxLength={64} autoComplete="off" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="waitingRoom" defaultChecked /> {t("meeting.waitingRoom")}</label>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending}>{t(pending ? "auth.wait" : instant ? "hero.start" : "app.schedule")}</Button>
    </form>
  );
}

/** Says which clock the date field above uses. Filled in after hydration. */
function ZoneHint() {
  const { t } = useI18n();
  const zone = useSyncExternalStore(() => () => {}, deviceZone, () => "");
  return zone ? <p className="-mt-2 text-xs text-muted-foreground">{t("analytics.timezone")}: {zone}</p> : null;
}

function MeetingList({ items, empty, siteUrl, notify }: { items: MeetingRow[]; empty: string; siteUrl?: string; notify: (n: Notice) => void }) {
  const { t } = useI18n();
  if (!items.length) return <p className="mt-3 rounded-2xl border border-dashed border-border p-6 text-center text-muted-foreground">{empty}</p>;
  return (
    <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-surface">
      {items.map((m) => (
        <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="break-words font-medium">{meetingTitle(m.title, t)}</p>
            <p className="text-xs text-muted-foreground"><LocalTime value={m.starts_at ?? m.created_at} /> · {m.code} · {t(`status.${m.status}`)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {m.status !== "cancelled" && <Link href={`/m/${m.code}`} className={buttonVariants({ variant: "outline" })}>{t("meeting.open")}</Link>}
            {m.status === "scheduled" && m.mine && siteUrl && (
              <>
                <CopyButton text={m.code} label={t("code.copy")} />
                <CopyButton text={`${siteUrl}/m/${m.code}`} label={t("code.copyInvite")} />
                <ResetCodeButton code={m.code} notify={notify} />
              </>
            )}
            {(m.status === "ended" || m.status === "cancelled") && <ClearButton meeting={m.id} notify={notify} />}
            {m.mine && <DeleteButton meeting={m.id} notify={notify} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Appeals is offered only to someone who has one, or whose account is not plainly active. */
function Shortcuts() {
  const { t } = useI18n();
  const { status } = useAccountStatus();
  const links: [string, MessageKey][] = [["/#faq", "nav.faq"], ["/app/reports", "admin.reports"]];
  if (status && (status.state !== "active" || status.appeals.length > 0)) links.push(["/suspended", "appeal.title"]);
  return (
    <nav aria-label={t("app.shortcuts")} className="-mt-4 flex flex-wrap gap-2">
      {links.map(([href, label]) => <Link key={href} href={href} className={buttonVariants({ variant: "outline" })}>{t(label)}</Link>)}
    </nav>
  );
}

function StartButton() {
  const { t } = useI18n();
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending}>{t(pending ? "auth.wait" : "hero.start")}</Button>;
}

/** Join by code or link, or start right away: the two things people come here to do. */
function MeetingActions() {
  const { t } = useI18n();
  const [joinState, join, joining] = useActionState(openByCode, {});
  const maintenance = useMaintenance().enabled;
  return (
    <section className="az-glow rounded-3xl border border-border bg-surface p-5 shadow-card sm:p-7">
      {maintenance && <p role="alert" className="mb-4 rounded-xl border border-border bg-muted p-3 text-sm">{t("maint.blocked")}</p>}
      <form action={join} className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-1 basis-64 gap-1.5 text-sm font-medium">{t("dash.codeOrLink")}
          <input name="code" placeholder="abc-defg-hjk" autoComplete="off" required
            className="h-12 min-w-0 rounded-full border border-border bg-background px-5 font-normal" />
        </label>
        <Button type="submit" size="lg" variant="outline" className="w-full sm:w-auto" disabled={joining}>{t("hero.join")}</Button>
      </form>
      <div className="mt-2"><FormMessage state={joinState} /></div>
      <div className="mt-3 grid gap-3 sm:flex sm:flex-wrap">
        <a href="#new" className={buttonVariants({ size: "lg" })}><Video className="size-5" aria-hidden />{t("meeting.new")}</a>
        <Link href="/app/schedule" className={buttonVariants({ size: "lg", variant: "outline" })}><CalendarPlus className="size-5" aria-hidden />{t("app.schedule")}</Link>
        <Link href="/app/history" className={buttonVariants({ size: "lg", variant: "ghost" })}><History className="size-5" aria-hidden />{t("app.history")}</Link>
      </div>
    </section>
  );
}

function Empty({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="mt-3 grid justify-items-center gap-3 rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
      <svg aria-hidden viewBox="0 0 120 88" className="w-32">
        <rect x="10" y="12" width="100" height="70" rx="12" className="fill-muted" />
        <rect x="10" y="12" width="100" height="18" rx="9" fill="var(--primary)" opacity="0.85" />
        <rect x="32" y="4" width="6" height="16" rx="3" fill="var(--violet)" /><rect x="82" y="4" width="6" height="16" rx="3" fill="var(--violet)" />
        <rect x="35" y="44" width="34" height="26" rx="6" fill="var(--teal)" /><path d="M72 53l14-8v24l-14-8z" fill="var(--teal)" />
      </svg>
      <p className="font-semibold">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{body}</p>
      {action}
    </div>
  );
}

export function Dashboard({ name, pmi, siteUrl, upcoming, recent }: { name: string; pmi: string; siteUrl: string; upcoming: MeetingRow[]; recent: MeetingRow[] }) {
  const { t } = useI18n();
  const [notice, notify] = useNotice();
  const starts = upcoming.map((m) => m.starts_at).filter((v): v is string => Boolean(v));
  return (
    <div className="mx-auto grid max-w-6xl gap-8">
      <h1 className="text-3xl font-bold tracking-tight">{t("app.welcome")}, {name}</h1>
      <Shortcuts />
      <InstallBanner />
      <MeetingActions />
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-8">
          <section>
            <h2 className="text-lg font-semibold">{t("meeting.upcoming")}</h2>
            {upcoming.length ? <MeetingList items={upcoming} empty="" siteUrl={siteUrl} notify={notify} />
              : <Empty title={t("meeting.none")} body={t("dash.emptyBody")} action={<a href="#new" className={buttonVariants()}>{t("meeting.new")}</a>} />}
          </section>
          <section>
            <h2 className="text-lg font-semibold">{t("meeting.recent")}</h2>
            {recent.length ? <MeetingList items={recent} empty="" notify={notify} /> : <Empty title={t("meeting.none")} body={t("dash.historyBody")} />}
          </section>
        </div>
        <aside className="grid gap-6">
          <Calendar starts={starts} />
          <section id="new" className="scroll-mt-6 rounded-2xl border border-border bg-surface p-5 shadow-card"><h2 className="mb-4 text-lg font-semibold">{t("meeting.new")}</h2><ScheduleForm instant /></section>
          <section className="rounded-2xl border border-border bg-surface p-5">
            <h2 className="mb-2 text-lg font-semibold">{t("meeting.personal")}</h2>
            <p className="font-mono text-sm">{pmi}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <form action={startPersonal}><StartButton /></form>
              <CopyButton text={pmi} label={t("code.copy")} />
              <CopyButton text={`${siteUrl}/m/${pmi}`} label={t("code.copyInvite")} />
              <ResetCodeButton code={pmi} notify={notify} />
            </div>
          </section>
        </aside>
      </div>
      <NotificationCenter />
      <NoticeBar notice={notice} siteUrl={siteUrl} onClose={() => notify(null)} />
    </div>
  );
}

export function SchedulePage() {
  const { t } = useI18n();
  return (<><h1 className="mb-6 text-3xl font-bold tracking-tight">{t("app.schedule")}</h1><ScheduleForm /></>);
}

export function HistoryPage({ items }: { items: MeetingRow[] }) {
  const { t } = useI18n();
  const [notice, notify] = useNotice();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">{t("app.history")}</h1>
        {items.length > 0 && <ClearButton meeting={null} notify={notify} />}
      </div>
      <MeetingList items={items} empty={t("meeting.none")} notify={notify} />
      <NoticeBar notice={notice} onClose={() => notify(null)} />
    </>
  );
}

export function JoinPage() {
  const { t } = useI18n();
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-6 p-6">
      <Logo />
      <h1 className="text-3xl font-bold tracking-tight">{t("hero.join")}</h1>
      <div className="w-80 max-w-full"><JoinForm /></div>
      <Link href="/" className="text-sm underline underline-offset-4">{t("coming.back")}</Link>
    </main>
  );
}
