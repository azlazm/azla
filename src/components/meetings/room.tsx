"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { startTransition, useActionState, useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { joinMeeting } from "@/lib/meetings/actions";
import { RoomRefresh, useRoomData, useRoomRefresh } from "@/lib/meetings/refresh";
import { setMeetingActive } from "@/lib/pwa/update";
import type { Lobby, Person, RoomSettings } from "@/lib/meetings/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/auth/forms";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/preferences";
import { Logo } from "@/components/site-header";
import { Attendance } from "./attendance";
import { download, toIcs } from "@/lib/meetings/files";
import { CopyButton } from "./common";

const MeetingRoom = dynamic(() => import("./meeting-room").then((m) => m.MeetingRoom), {
  ssr: false,
  loading: () => <div className="mt-8 min-h-40 animate-pulse rounded-2xl border border-border" />,
});

/** Re-reads server data while the page is visible. */
function usePolling(active: boolean, every: number) {
  const refresh = useRoomRefresh();
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => { if (!document.hidden) void refresh(); }, every);
    return () => clearInterval(id);
  }, [active, every, refresh]);
}

type Props = { lobby: Lobby; people: Person[]; settings: RoomSettings | null; userId: string; link: string; presenters: string[]; startedAt: string | null; timeLimit: { seconds: number; crowded: boolean } | null; maintenance: boolean; schedule: { starts_at: string; duration_minutes: number } | null };

export function Room(initial: Props) {
  const [props, refresh] = useRoomData(initial);
  return <RoomRefresh value={refresh}><RoomView {...props} /></RoomRefresh>;
}

function RoomView(props: Props) {
  const { lobby } = props;
  const { t } = useI18n();
  const closed = lobby.status === "ended" || lobby.status === "cancelled";
  // A page opened during maintenance never shows the room. One already in it stays until disconnected.
  const [openedNormally] = useState(() => !props.maintenance);
  const blocked = props.maintenance && !openedNormally && !closed;
  const inside = !closed && lobby.mine === "admitted" && props.settings !== null;
  // Ordinary participants refresh less often to spare the server in large classes.
  const participant = props.people.some((p) => p.user_id === props.userId && p.role === "participant");
  // While someone is in the call, the update notice stays away.
  useEffect(() => {
    if (!inside) return;
    setMeetingActive(true);
    return () => setMeetingActive(false);
  }, [inside]);
  // In the meeting, LiveKit messages bring most changes at once; this is the fallback.
  usePolling(!closed && (lobby.mine === "admitted" || lobby.mine === "waiting"), lobby.mine === "waiting" ? 3000 : participant ? 8000 : 5000);
  return (
    <main className="mx-auto max-w-6xl p-6">
      <header className="flex flex-wrap items-center justify-between gap-3"><Logo /><div className="flex gap-2"><LanguageSwitcher /><ThemeSwitcher /></div></header>
      <h1 className="mt-10 text-3xl font-bold tracking-tight">{lobby.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t("meeting.hostedBy")} {lobby.host} · <span className="font-mono">{lobby.code}</span></p>
      {closed ? (
        <div className="mt-8 grid gap-4">
          <p>{t("meeting.ended")}</p>
          {props.people.some((p) => p.user_id === props.userId && p.role !== "participant") && <Attendance meeting={lobby.id} code={lobby.code} />}
        </div>
      )
        : blocked ? <p role="alert" className="mt-8 rounded-2xl border border-border p-8 text-center">{t("maint.blocked")}</p>
        : lobby.mine === "removed" ? <p role="alert" className="mt-8">{t("meeting.removed")}</p>
        : lobby.mine === "rejected" ? <p role="alert" className="mt-8">{t("meeting.rejected")}</p>
        : lobby.mine === "waiting" ? <p role="status" className="mt-8 rounded-2xl border border-border p-8 text-center">{t("meeting.waiting")}</p>
        : inside && lobby.status === "scheduled" ? <NotStarted {...props} />
        : inside ? <MeetingRoom {...props} settings={props.settings!} />
        : <Join lobby={lobby} />}
      <Link href="/app" className={buttonVariants({ variant: "ghost", className: "mt-8" })}>{t("meeting.leave")}</Link>
    </main>
  );
}

/** A scheduled meeting opens when its host starts it. */
function NotStarted({ lobby, people, userId, link, schedule }: Props) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(joinMeeting, {});
  const host = people.some((p) => p.user_id === userId && p.role === "host");
  return (
    <div className="mt-8 grid justify-items-start gap-4">
      <p role="status">{t("meeting.notStarted")}</p>
      <FormMessage state={state} />
      {host && (
        <form action={action}>
          <input type="hidden" name="code" value={lobby.code} />
          <Button type="submit" size="lg" disabled={pending}>{t(pending ? "auth.wait" : "hero.start")}</Button>
        </form>
      )}
      <div className="flex flex-wrap gap-2">
        <CopyButton text={`${lobby.title}\n${link}`} label={t("meeting.copyInvite")} />
        {host && <Link href={`/m/${lobby.code}/invites`} className={buttonVariants({ variant: "outline" })}>{t("invite.title")}</Link>}
        {schedule && (
          <Button type="button" variant="outline" onClick={() => download(`${lobby.code}.ics`, toIcs({ id: lobby.id, title: lobby.title, start: schedule.starts_at, minutes: schedule.duration_minutes, url: link }), "text/calendar")}>
            {t("meeting.calendar")}
          </Button>
        )}
      </div>
    </div>
  );
}

function Join({ lobby }: { lobby: Lobby }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(joinMeeting, {});
  if (lobby.invite_only) return <p role="status" className="mt-8">{t("meeting.inviteOnly")}</p>;
  return (
    <form method="post" className="mt-8 grid max-w-sm gap-4"
      onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }}>
      <input type="hidden" name="code" value={lobby.code} />
      {lobby.has_password && <Field label={t("auth.password")} name="password" type="password" maxLength={64} required />}
      <FormMessage state={state} />
      <Button type="submit" size="lg" disabled={pending}>{t(pending ? "auth.wait" : "hero.join")}</Button>
    </form>
  );
}
