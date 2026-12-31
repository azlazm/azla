"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import {
  RoomAudioRenderer, RoomContext, StartAudio, useConnectionState, useLocalParticipant, useLocalParticipantPermissions,
  useMediaDeviceSelect, useParticipants,
} from "@livekit/components-react";
import "@livekit/components-styles";
import { ConnectionState, Room, RoomEvent, ScreenSharePresets, VideoPresets } from "livekit-client";
import {
  ChartColumn, Ellipsis, Hand as HandIcon, Info, LayoutGrid, Lock, Maximize, MessageSquare, Mic, MicOff, MonitorUp, PenLine, Captions,
  PhoneOff, ImageIcon, ShieldCheck, Smile, Users, Video, VideoOff, X,
} from "lucide-react";
import { LogoMark } from "@/components/brand";
import { BackgroundPanel } from "@/components/backgrounds/panel";
import { useBackground } from "@/components/backgrounds/use-background";
import { DeleteButton } from "./history-actions";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { endMeeting, enforceRoom, manageParticipant, moderate, setPresenter, updateSetting } from "@/lib/meetings/actions";
import { isViewer, type ModerationAction } from "@/lib/meetings/media";
import { handRank } from "@/lib/meetings/hands";
import { liveReactions, type Signal } from "@/lib/meetings/signals";
import { useHands } from "@/lib/meetings/use-hands";
import { useSignals } from "@/lib/meetings/use-signals";
import { settingKeys, type ManageAction, type SettingKey } from "@/lib/meetings/schemas";
import type { Lobby, Person, RoomSettings } from "@/lib/meetings/types";
import { download, toIcs } from "@/lib/meetings/files";
import { record } from "@/lib/perf";
import { Diagnostics } from "@/components/diagnostics";
import { Button, buttonVariants } from "@/components/ui/button";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/preferences";
import { FloatingReactions, Stage, type Floating } from "./call";
import { useReactions } from "@/lib/meetings/use-reactions";
import { Chat } from "./chat";
import { Polls } from "./polls";
import { Whiteboard } from "./whiteboard";
import { Recorder } from "./recorder";
import { Attendance } from "./attendance";
import { ReportForm } from "./report-form";
import { CopyButton, meetingTitle } from "./common";
import { HandQueue, HandToasts, useHandAlerts } from "./hands";
import { TimeLeft } from "./time-left";
import { useRoomRefresh } from "@/lib/meetings/refresh";
import { BackupStage } from "./backup-stage";
import { useBackup } from "@/lib/video/use-backup";
import { ToolButton } from "./toolbar";
import { CaptionBar, CaptionRequest, useCaptionFeed, useCaptions } from "./captions";

type Props = {
  lobby: Lobby; people: Person[]; settings: RoomSettings; userId: string; link: string; presenters: string[];
  schedule: { starts_at: string; duration_minutes: number } | null; startedAt: string | null; timeLimit: { seconds: number; crowded: boolean } | null; maintenance: boolean;
};
type Panel = "chat" | "people" | "board" | "polls" | "info" | "more" | "reactions" | "background";

/** Keeps the meeting inside the visible area when a phone keyboard or browser bar appears. */
function useVisibleArea() {
  const value = useSyncExternalStore(
    (update) => {
      const view = window.visualViewport;
      view?.addEventListener("resize", update);
      view?.addEventListener("scroll", update);
      return () => { view?.removeEventListener("resize", update); view?.removeEventListener("scroll", update); };
    },
    () => (window.visualViewport ? `${window.visualViewport.height}|${window.visualViewport.offsetTop}` : ""),
    () => "",
  );
  if (!value) return { height: "100dvh", top: 0 };
  const [height, top] = value.split("|").map(Number);
  return { height, top };
}

function Elapsed({ since }: { since: string | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!since || now === null) return null;
  const s = Math.max(0, Math.floor((now - Date.parse(since)) / 1000));
  return <span className="tabular-nums">{[Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, "0")).join(":")}</span>;
}

export function MeetingRoom(props: Props) {
  const [room] = useState(() => new Room({ adaptiveStream: { pixelDensity: "screen" }, dynacast: true }));
  useEffect(() => () => { void room.disconnect(); }, [room]);
  return (
    <RoomContext.Provider value={room}>
      <Meeting {...props} room={room} />
    </RoomContext.Provider>
  );
}

function Meeting({ room, lobby, people, settings, userId, link, presenters, schedule, startedAt, timeLimit, maintenance }: Props & { room: Room }) {
  const { t } = useI18n();
  const router = useRouter();
  const refresh = useRoomRefresh();
  const area = useVisibleArea();
  const box = useRef<HTMLDivElement>(null);

  const me = people.find((p) => p.user_id === userId);
  const isHost = me?.role === "host";
  const moderator = isHost || me?.role === "cohost";
  const admitted = people.filter((p) => p.status === "admitted");
  const waiting = people.filter((p) => p.status === "waiting");
  const viewer = isViewer(me?.role ?? "participant", { ...settings, presenter: presenters.includes(userId) });
  const stageRights = moderator || (settings.webinar && presenters.includes(userId));
  const canSpeak = !viewer && (stageRights || settings.allow_unmute);
  const canShare = !viewer && (stageRights || settings.allow_screen_share);

  const [speakerView, setSpeakerView] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [opened, setOpened] = useState<Panel[]>(["chat"]);
  const toggle = (next: Panel) => {
    setOpened((now) => (now.includes(next) ? now : [...now, next]));
    setPanel((now) => (now === next ? null : next));
  };

  // Video connection
  const state = useConnectionState(room);
  const connected = state === ConnectionState.Connected;
  const { isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } = useLocalParticipant();
  const [joining, setJoining] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  // Whether this page ever reached the video room, to word the maintenance notice correctly.
  const [joined, setJoined] = useState(false);
  if (connected && !joined) setJoined(true);
  // Backup video: the server decides, and every page of the meeting follows.
  const backup = useBackup(lobby.code, lobby.id, connected, joined);
  const { onBackup, connection } = backup;
  useEffect(() => {
    if (onBackup && room.state !== ConnectionState.Disconnected) void room.disconnect();
  }, [onBackup, room, state]);
  // While on the backup there are no LiveKit messages to announce changes.
  useEffect(() => {
    if (!onBackup) return;
    const id = setInterval(() => void refresh(), 15000);
    return () => clearInterval(id);
  }, [onBackup, refresh]);
  // The meeting ended, the person was removed, or maintenance started.
  useEffect(() => { if (connection === null) void refresh(); }, [connection, refresh]);
  // Learn the reason for a sudden disconnect without waiting for the next refresh.
  useEffect(() => {
    const look = () => void refresh();
    room.on(RoomEvent.Disconnected, look);
    return () => { room.off(RoomEvent.Disconnected, look); };
  }, [room, refresh]);
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(true);
  const [hd, setHd] = useState(true);
  const background = useBackground();
  const canCapture = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;

  const media = async (name: string, job: () => Promise<unknown>) => {
    setBusy(name);
    setError(null);
    try { await job(); } catch { setError("call.deviceError"); } finally { setBusy(null); }
  };
  const cameraOptions = () => ({ resolution: (hd ? VideoPresets.h720 : VideoPresets.h360).resolution });

  async function connect() {
    setJoining(true);
    setError(null);
    try {
      // A late arrival goes straight to whichever connection the meeting uses.
      if ((await backup.check())?.connection === "backup") return setJoined(true);
      const response = await fetch("/api/livekit/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: lobby.code }) });
      const data = await response.json();
      if (data.error === "maintenance") return setError("maint.blocked");
      if (!response.ok) return setError(response.status === 409 ? "call.full" : response.status === 503 ? "call.notConfigured" : response.status === 429 ? "auth.rateLimited" : "auth.failed");
      await room.connect(data.url, data.token);
      if (mic && canSpeak) await media("mic", () => room.localParticipant.setMicrophoneEnabled(true));
      if (camera && !viewer) await media("camera", () => room.localParticipant.setCameraEnabled(true, cameraOptions()));
    } catch {
      setError("call.connectionError");
    } finally {
      setJoining(false);
    }
  }

  // The backup could not be reached by anyone: return to the primary connection.
  const reconnect = useRef(connect);
  useEffect(() => { reconnect.current = connect; });
  const wasOnBackup = useRef(false);
  useEffect(() => {
    const back = wasOnBackup.current && connection === "primary";
    wasOnBackup.current = onBackup;
    if (!back) return;
    const id = setTimeout(() => void reconnect.current(), 0);
    return () => clearTimeout(id);
  }, [onBackup, connection]);

  const share = () => media("share", () => room.localParticipant.setScreenShareEnabled(!isScreenShareEnabled,
    // Slides and text need full resolution more than smooth motion, so send one sharp 1080p layer.
    { audio: true, contentHint: "detail", resolution: ScreenSharePresets.h1080fps15.resolution },
    { simulcast: false, screenShareEncoding: ScreenSharePresets.h1080fps15.encoding }));

  // Raised hands, reactions and instant updates
  const alerts = useHandAlerts(moderator);
  const { hands, show, setHand, clearAll } = useHands(lobby.id, userId, alerts.onRaised);
  const [floating, setFloating] = useState<Floating[]>([]);
  const [chatPing, setChatPing] = useState(0);
  const [seenMessages, setSeenMessages] = useState<number | null>(null);
  const [messages, setMessages] = useState(0);
  const sent = useRef(new Map<string, number>());
  const lastRefresh = useRef(0);
  const lastReaction = useRef(-1000);

  const float = useCallback((emoji: string, name: string, key: string) => {
    setFloating((now) => [...now.slice(-19), { key, emoji, name, left: 5 + Math.random() * 80 }]);
    setTimeout(() => setFloating((now) => now.filter((f) => f.key !== key)), 3000);
  }, []);

  const roleOf = (identity: string) => admitted.find((p) => p.user_id === identity)?.role
    // Someone who was just admitted may not be in this page's list yet.
    ?? (room.remoteParticipants.has(identity) ? "participant" as const : undefined);

  const feed = useCaptionFeed();
  const publish = useSignals(room, lobby.id, roleOf, (signal: Signal, sender: string, reply) => {
    if (signal.type === "raise_hand") {
      show(sender, true);
      if (moderator) requestAnimationFrame(() => reply({ type: "ack", ref: signal.id }, [sender]));
    } else if (signal.type === "lower_hand") show(signal.target, false);
    else if (signal.type === "clear_hands") hands.forEach((h) => show(h.user_id, false));
    else if (signal.type === "ack") {
      const start = sent.current.get(signal.ref);
      if (start !== undefined) record("remote", performance.now() - start);
    } else if (signal.type === "caption" || signal.type === "captions_wanted") feed.receive(signal, sender);
    else if (signal.type === "chat") setChatPing((n) => n + 1);
    else if (signal.type === "reaction") float(signal.emoji, admitted.find((p) => p.user_id === sender)?.display_name ?? "", signal.id);
    else if (signal.type === "refresh" && Date.now() - lastRefresh.current > 500) {
      lastRefresh.current = Date.now();
      void refresh();
    }
  });

  // Captions travel over the primary connection only.
  const captionsAvailable = connected && !onBackup;
  const captions = useCaptions({ room, feed, publish, userId, available: captionsAvailable, micOn: isMicrophoneEnabled });
  const nameOf = (user: string) => admitted.find((p) => p.user_id === user)?.display_name ?? t("cc.someone");

  const sendReaction = useReactions(lobby.id, userId, connected || onBackup, (emoji, user, key) =>
    float(emoji, admitted.find((p) => p.user_id === user)?.display_name ?? "", key));
  // While a move is under way some people are no longer on LiveKit.
  const moving = backup.optimizing || onBackup;
  const movingRef = useRef(moving);
  useEffect(() => { movingRef.current = moving; });

  const changeHand = async (user: string, raised: boolean) => {
    const start = performance.now();
    const id = publish(raised ? { type: "raise_hand" } : { type: "lower_hand", target: user });
    sent.current.set(id, start);
    const saved = await setHand(user, raised);
    if (!saved) {
      // The database refused: take the hand back everywhere.
      setError("auth.failed");
      publish({ type: "lower_hand", target: user });
    }
    return saved;
  };

  // `at` is the click's own timestamp: at most one reaction per second.
  const react = (emoji: (typeof liveReactions)[number], at: number) => {
    if (at - lastReaction.current < 1000) return;
    lastReaction.current = at;
    if (moving) {
      float(emoji, t("chat.you"), `mine-${at}`);
      void sendReaction(emoji);
    } else float(emoji, t("chat.you"), publish({ type: "reaction", emoji }));
    setPanel(null);
  };

  // A person who leaves does not keep a hand up. One moderator's page lowers it after a grace period.
  const handsNow = useRef(hands);
  useEffect(() => { handsNow.current = hands; });
  useEffect(() => {
    if (!moderator) return;
    const left = (participant: { identity: string }) => {
      setTimeout(() => {
        // Changing video provider is not leaving: hands stay up.
        if (movingRef.current || room.state !== ConnectionState.Connected) return;
        if (!room.remoteParticipants.has(participant.identity) && handRank(handsNow.current, participant.identity) >= 0)
          void setHand(participant.identity, false);
      }, 15000);
    };
    room.on(RoomEvent.ParticipantDisconnected, left);
    return () => { room.off(RoomEvent.ParticipantDisconnected, left); };
  }, [moderator, room, setHand]);

  useEffect(() => {
    if (!moderator) return;
    const id = setInterval(() => { enforceRoom(lobby.id); }, 30000);
    return () => clearInterval(id);
  }, [moderator, lobby.id]);

  // A presenter change reaches LiveKit first; fetch the matching buttons right away.
  const canPublish = useLocalParticipantPermissions()?.canPublish;
  useEffect(() => { void refresh(); }, [canPublish, refresh]);

  // Host actions go through the server, then everyone else is told to refresh.
  const [pending, start] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic(settings);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const run = (job: () => Promise<boolean>) => start(async () => {
    setNotice(null);
    setError(null);
    const began = performance.now();
    const done = await job().catch(() => false);
    record("server", performance.now() - began);
    if (done) publish({ type: "refresh" });
    else setError("auth.failed");
  });
  const changeSetting = (key: SettingKey, value: boolean) => start(async () => {
    setOptimistic({ ...settings, [key]: value });
    const began = performance.now();
    const done = await updateSetting(lobby.id, key, value).catch(() => false);
    record("server", performance.now() - began);
    if (done) publish({ type: "refresh" });
    else setError("auth.failed");
  });
  const stop = (user: string | null, action: ModerationAction) => start(async () => {
    const result = await moderate(lobby.id, user, action).catch(() => null);
    if (result === null) setError("auth.failed");
    else setNotice(result);
  });
  const act = (person: Person, action: ManageAction) => {
    if ((action === "remove" || action === "transfer") && !window.confirm(`${t(`manage.${action}`)}: ${person.display_name}?`)) return;
    run(() => manageParticipant(lobby.id, person.user_id, action));
  };

  async function leave() {
    if (handRank(hands, userId) >= 0) await changeHand(userId, false);
    await room.disconnect();
    router.push("/app");
  }

  const raised = handRank(hands, userId) >= 0;
  const unread = seenMessages === null || panel === "chat" ? 0 : Math.max(0, messages - seenMessages);
  if (panel === "chat" && seenMessages !== messages) setSeenMessages(messages);
  else if (seenMessages === null && messages > 0) setSeenMessages(messages);
  const onCount = useCallback((n: number) => setMessages(n), []);
  const videoCount = useParticipants().length;
  const invitation = `${lobby.title}\n${link}`;
  const icon = "size-5";

  return (
    <div ref={box} className="fixed inset-x-0 z-40 flex flex-col bg-background" style={{ height: area.height, top: area.top }}>
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-sm">
        <LogoMark />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold">{meetingTitle(lobby.title, t)}</h1>
          <p className="truncate text-xs text-muted-foreground"><span className="font-mono">{lobby.code}</span> · <Elapsed since={startedAt} /></p>
        </div>
        <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex" title={t("room.encrypted")}>
          <ShieldCheck className="size-4" />{optimistic.locked && <Lock className="size-4" />}<span className="hidden lg:inline">{t("room.encrypted")}</span>
        </span>
        <span className="flex items-center gap-1 text-xs" role="status">
          <span className={`size-2 rounded-full ${connected || onBackup ? "bg-green-500" : state === ConnectionState.Disconnected ? "bg-muted-foreground" : "bg-amber-400"}`} />
          <span className="hidden sm:inline">{t(connected || onBackup ? "room.connected" : state === ConnectionState.Disconnected ? "room.noVideo" : "room.reconnecting")}</span>
        </span>
        <span className="flex items-center gap-1 text-xs"><Users className="size-4" />{connected ? `${videoCount}/` : ""}{admitted.length}</span>
        <button type="button" className="grid size-10 place-items-center rounded-full hover:bg-muted" aria-label={t("call.fullscreen")} title={t("call.fullscreen")}
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen?.())}><Maximize className="size-4" /></button>
      </header>
      {timeLimit && <TimeLeft {...timeLimit} />}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div data-lk-theme="default" className="relative min-h-0 min-w-0 flex-1 bg-black text-white">
          {backup.optimizing && !onBackup && (
            <p role="status" className="absolute inset-x-0 top-3 z-10 text-center text-sm">{t("video.optimizing")}</p>
          )}
          {onBackup && !maintenance ? (
            <>
              <BackupStage key={backup.room} code={lobby.code} mic={mic && canSpeak} camera={camera && !viewer} />
              <FloatingReactions floating={floating} />
            </>
          ) : state === ConnectionState.Disconnected && maintenance ? (
            <div className="grid h-full place-items-center p-4 text-center">
              <p role="alert" className="max-w-xs text-sm">{t(joined ? "maint.stopped" : "maint.blocked")}</p>
            </div>
          ) : state === ConnectionState.Disconnected ? (
            <div className="grid h-full place-items-center overflow-y-auto p-4">
              <div className="grid w-full max-w-xs gap-3">
                {viewer && <p role="status" className="text-sm">{t("webinar.viewerNotice")}</p>}
                {([["call.startMic", mic && canSpeak, setMic, !canSpeak], ["call.startCamera", camera && !viewer, setCamera, viewer], ["call.hd", hd, setHd, false]] as const).map(([label, value, set, off]) => (
                  <label key={label} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="size-5" checked={value} disabled={off} onChange={(e) => set(e.target.checked)} />{t(label)}</label>
                ))}
                <button type="button" disabled={joining} onClick={connect} className="h-12 rounded-full bg-white font-semibold text-black disabled:opacity-60">{t(joining ? "auth.wait" : "call.join")}</button>
              </div>
            </div>
          ) : (
            <Stage webinar={optimistic.webinar} speakerView={speakerView} hands={hands} floating={floating} />
          )}
          <RoomAudioRenderer />
          <StartAudio label={t("call.startAudio")} />
        </div>

        <aside hidden={!panel} aria-label={panel ? t(`room.${panel}`) : undefined}
          className={`flex min-h-0 shrink-0 flex-col border-border bg-background max-md:border-t md:border-s ${panel === "reactions" ? "max-md:h-auto" : panel === "board" ? "max-md:h-[62%] md:w-[min(42rem,55%)]" : "max-md:h-[55%]"} ${panel === "board" ? "" : "md:w-80 lg:w-96"}`}>
          <div className="flex shrink-0 items-center justify-between px-3 py-1">
            <h2 className="font-semibold">{panel ? t(`room.${panel}`) : ""}</h2>
            <button type="button" className="grid size-11 place-items-center rounded-full hover:bg-muted" aria-label={t("hands.close")} onClick={() => setPanel(null)}><X className="size-5" /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
            {/* Panels stay mounted once opened, so drafts, drawings and recordings survive switching. */}
            <div hidden={panel !== "chat"} className="h-full">
              <Chat meeting={lobby.id} userId={userId} people={people} canChat={moderator || optimistic.allow_chat} canPrivate={moderator || optimistic.allow_private_chat}
                ping={chatPing} onCount={onCount} onSent={(to) => publish({ type: "chat" }, to ? [to] : undefined)} />
            </div>
            {opened.includes("board") && <div hidden={panel !== "board"}><Whiteboard meeting={lobby.id} moderator={moderator} canDraw={moderator || optimistic.allow_whiteboard} /></div>}
            {opened.includes("polls") && <div hidden={panel !== "polls"}><Polls meeting={lobby.id} moderator={moderator} /></div>}

            {panel === "people" && (
              <div className="grid gap-4">
                {moderator && waiting.length > 0 && (
                  <section>
                    <h3 className="font-semibold">{t("meeting.waitingRoom")} ({waiting.length})</h3>
                    {waiting.map((p) => (
                      <div key={p.user_id} className="flex flex-wrap items-center gap-2 py-2 text-sm"><span className="flex-1">{p.display_name}</span>
                        <Button type="button" disabled={pending} onClick={() => act(p, "admit")}>{t("manage.admit")}</Button>
                        <Button type="button" variant="outline" disabled={pending} onClick={() => act(p, "reject")}>{t("manage.reject")}</Button>
                      </div>
                    ))}
                  </section>
                )}
                {moderator && (
                  <HandQueue hands={hands} people={admitted} webinar={optimistic.webinar} disabled={pending} alerts={alerts}
                    onLower={(user) => void changeHand(user, false)}
                    onClear={async () => { publish({ type: "clear_hands" }); if (!(await clearAll())) setError("auth.failed"); }}
                    onInvite={(user) => run(async () => (await setPresenter(lobby.id, user, true)) && changeHand(user, false))} />
                )}
                <section>
                  <h3 className="font-semibold">{t("meeting.people")} ({admitted.length})</h3>
                  {moderator && admitted.some((p) => p.role === "participant") && (
                    <Button type="button" variant="outline" className="mt-2" disabled={pending || onBackup} onClick={() => stop(null, "mute")}>{t("manage.muteAll")}</Button>
                  )}
                  <ul className="divide-y divide-border">
                    {[...admitted].sort((a, b) => (handRank(hands, a.user_id) + 1 || 1e6) - (handRank(hands, b.user_id) + 1 || 1e6)).map((p) => {
                      const rank = handRank(hands, p.user_id);
                      const manageable = moderator && p.user_id !== userId && p.role !== "host" && (isHost || p.role !== "cohost");
                      return (
                        <li key={p.user_id} className="py-2 text-sm">
                          <div className="flex min-h-9 items-center gap-2">
                            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted font-semibold">{p.display_name.slice(0, 1).toUpperCase()}</span>
                            <span className="min-w-0 flex-1 truncate">{p.display_name}
                              <span className="ms-2 text-xs text-muted-foreground">{t(`role.${p.role}`)}{optimistic.webinar && p.role === "participant" && ` · ${t(presenters.includes(p.user_id) ? "webinar.presenter" : "webinar.viewer")}`}</span>
                            </span>
                            {rank >= 0 && <span role="img" aria-label={t("chat.handRaised")} className="rounded-full bg-amber-400 px-2 py-0.5 font-bold text-black">✋ {rank + 1}</span>}
                          </div>
                          {(manageable || (isHost && p.user_id !== userId)) && (
                            <details>
                              <summary className="cursor-pointer py-1 text-xs text-muted-foreground">{t("room.manage")}</summary>
                              <div className="flex flex-wrap gap-2 py-1">
                                {manageable && optimistic.webinar && p.role === "participant" && (
                                  <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => setPresenter(lobby.id, p.user_id, !presenters.includes(p.user_id)))}>
                                    {t(presenters.includes(p.user_id) ? "webinar.removePresenter" : "webinar.makePresenter")}
                                  </Button>
                                )}
                                {manageable && (["mute", "stopVideo"] as const).map((action) => (
                                  <Button key={action} type="button" variant="outline" disabled={pending || onBackup} onClick={() => stop(p.user_id, action)}>{t(`manage.${action}`)}</Button>
                                ))}
                                {manageable && <Button type="button" variant="outline" disabled={pending} onClick={() => act(p, "remove")}>{t("manage.remove")}</Button>}
                                {isHost && p.user_id !== userId && <>
                                  <Button type="button" variant="outline" disabled={pending} onClick={() => act(p, p.role === "cohost" ? "uncohost" : "cohost")}>{t(`manage.${p.role === "cohost" ? "uncohost" : "cohost"}`)}</Button>
                                  {!/^\d{10}$/.test(lobby.code) && <Button type="button" variant="outline" disabled={pending} onClick={() => act(p, "transfer")}>{t("manage.transfer")}</Button>}
                                </>}
                              </div>
                            </details>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              </div>
            )}

            {panel === "reactions" && (
              <div className="grid grid-cols-5 gap-2">
                {liveReactions.map((emoji) => (
                  <button key={emoji} type="button" disabled={!connected && !onBackup} className="h-12 rounded-xl bg-muted text-2xl disabled:opacity-40" aria-label={`${t("chat.react")} ${emoji}`} onClick={(e) => react(emoji, e.timeStamp)}>{emoji}</button>
                ))}
                {!connected && !onBackup && <p className="col-span-5 text-sm text-muted-foreground">{t("room.joinFirst")}</p>}
              </div>
            )}

            <div hidden={panel !== "background"}><BackgroundPanel background={background} open={panel === "background"} /></div>

            {panel === "more" && (
              <div className="grid gap-3">
                <div className="grid grid-cols-2 gap-2 lg:hidden">
                  <Button type="button" variant="outline" onClick={() => toggle("people")}>{t("room.people")} ({admitted.length})</Button>
                  <Button type="button" variant="outline" onClick={() => toggle("reactions")}>{t("room.reactions")}</Button>
                  <Button type="button" variant="outline" disabled={!captionsAvailable} aria-pressed={feed.show} onClick={() => { feed.setShow(!feed.show); setPanel(null); }}>{t("cc.title")}</Button>
                  <Button type="button" variant="outline" onClick={() => toggle("board")}>{t("room.board")}</Button>
                  <Button type="button" variant="outline" onClick={() => toggle("polls")}>{t("room.polls")}</Button>
                  <Button type="button" variant="outline" onClick={() => toggle("info")}>{t("room.info")}</Button>
                  {canCapture && !onBackup && <Button type="button" variant="outline" disabled={!connected || !canShare} onClick={share}>{t("call.share")}</Button>}
                </div>
                <Button type="button" variant="outline" disabled={viewer || onBackup} onClick={() => toggle("background")}>{t("room.background")}</Button>
                <Button type="button" variant="outline" disabled={onBackup} aria-pressed={speakerView} onClick={() => setSpeakerView(!speakerView)}>{t(speakerView ? "call.gallery" : "call.speakerView")}</Button>
                {connected && <>
                  <Device kind="audioinput" label={t("call.chooseMic")} />
                  <Device kind="videoinput" label={t("call.chooseCamera")} />
                  <Device kind="audiooutput" label={t("call.speaker")} />
                </>}
                <div className="flex flex-wrap gap-2"><LanguageSwitcher /><ThemeSwitcher /></div>
              </div>
            )}

            {opened.includes("info") && (
              <div hidden={panel !== "info"} className="grid gap-4">
                <p className="text-sm text-muted-foreground">{t("meeting.hostedBy")} {lobby.host}</p>
                <div className="flex flex-wrap gap-2">
                  <CopyButton text={invitation} label={t("meeting.copyInvite")} />
                  {moderator && <Link href={`/m/${lobby.code}/invites`} target="_blank" className={buttonVariants({ variant: "outline" })}>{t("invite.title")}</Link>}
                  <a className={buttonVariants({ variant: "outline" })} href={`mailto:?subject=${encodeURIComponent(lobby.title)}&body=${encodeURIComponent(invitation)}`}>{t("meeting.email")}</a>
                  {schedule && <Button type="button" variant="outline" onClick={() => download(`${lobby.code}.ics`, toIcs({ id: lobby.id, title: lobby.title, start: schedule.starts_at, minutes: schedule.duration_minutes, url: link }), "text/calendar")}>{t("meeting.calendar")}</Button>}
                </div>
                {moderator && (
                  <section className="grid gap-1">
                    <h3 className="font-semibold">{t("app.settings")}</h3>
                    {settingKeys.map((key) => (
                      <label key={key} className="flex min-h-11 items-center gap-3 text-sm">
                        <input type="checkbox" className="size-5" checked={optimistic[key]} disabled={pending || (onBackup && (key === "allow_unmute" || key === "allow_screen_share"))} onChange={(e) => changeSetting(key, e.target.checked)} />{t(`setting.${key}`)}
                      </label>
                    ))}
                  </section>
                )}
                {moderator && <><Recorder meeting={lobby.id} /><Attendance meeting={lobby.id} code={lobby.code} /></>}
                <ReportForm meeting={lobby.id} people={admitted.filter((p) => p.user_id !== userId)} />
                <Diagnostics />
                {isHost && <Button type="button" disabled={pending} className="justify-self-start bg-red-600 text-white" onClick={() => window.confirm(t("meeting.endConfirm")) && run(() => endMeeting(lobby.id))}>{t("meeting.end")}</Button>}
                {isHost && <div className="justify-self-start"><DeleteButton meeting={lobby.id} onDeleted={() => void leave()} /></div>}
              </div>
            )}
          </div>
        </aside>
      </div>

      {captionsAvailable && <CaptionRequest captions={captions} name={nameOf(feed.readers[0])} open={feed.show} />}
      {feed.show && (captionsAvailable
        ? <CaptionBar captions={captions} lines={feed.lines} nameOf={nameOf} micOn={isMicrophoneEnabled} onClose={() => feed.setShow(false)} />
        : <p role="status" className="shrink-0 border-t border-border px-3 py-2 text-center text-sm text-muted-foreground">{t("cc.notNow")}</p>)}

      {(error || notice) && <p role="alert" className={`shrink-0 px-3 py-1 text-center text-sm ${error ? "text-red-500" : ""}`}>{t((error ?? notice)!)}</p>}

      <nav aria-label={t("room.controls")} className="flex shrink-0 items-center justify-center gap-2 border-t border-border px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 md:gap-3">
        {!onBackup && <>
        <ToolButton label={t("call.mic")} icon={isMicrophoneEnabled ? <Mic className={icon} /> : <MicOff className={icon} />} off={!isMicrophoneEnabled} busy={busy === "mic"} disabled={!connected || !canSpeak}
          onClick={() => media("mic", () => room.localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled))} />
        <ToolButton label={t("call.camera")} icon={isCameraEnabled ? <Video className={icon} /> : <VideoOff className={icon} />} off={!isCameraEnabled} busy={busy === "camera"} disabled={!connected || viewer}
          onClick={() => media("camera", () => room.localParticipant.setCameraEnabled(!isCameraEnabled, cameraOptions()))} />
        {canCapture && <ToolButton wide label={t("call.share")} icon={<MonitorUp className={icon} />} active={isScreenShareEnabled} busy={busy === "share"} disabled={!connected || !canShare} onClick={share} />}
        </>}
        <ToolButton label={t(raised ? "chat.lowerHand" : "chat.raiseHand")} icon={<HandIcon className={icon} />} active={raised} onClick={() => void changeHand(userId, !raised)} />
        <ToolButton wide label={t("room.reactions")} icon={<Smile className={icon} />} active={panel === "reactions"} onClick={() => toggle("reactions")} />
        <ToolButton label={t("room.chat")} icon={<MessageSquare className={icon} />} active={panel === "chat"} badge={unread} onClick={() => toggle("chat")} />
        <ToolButton wide label={t("cc.title")} icon={<Captions className={icon} />} active={feed.show} disabled={!captionsAvailable} onClick={() => feed.setShow(!feed.show)} />
        <ToolButton wide label={t("room.people")} icon={<Users className={icon} />} active={panel === "people"} badge={moderator ? waiting.length + hands.length : 0} onClick={() => toggle("people")} />
        <ToolButton wide label={t("room.background")} icon={<ImageIcon className={icon} />} active={panel === "background"} disabled={viewer || onBackup} onClick={() => toggle("background")} />
        <ToolButton wide label={t("room.board")} icon={<PenLine className={icon} />} active={panel === "board"} onClick={() => toggle("board")} />
        <ToolButton wide label={t("room.polls")} icon={<ChartColumn className={icon} />} active={panel === "polls"} onClick={() => toggle("polls")} />
        <ToolButton wide label={t("room.info")} icon={<Info className={icon} />} active={panel === "info"} onClick={() => toggle("info")} />
        <ToolButton wide label={t(speakerView ? "call.gallery" : "call.speakerView")} icon={<LayoutGrid className={icon} />} active={speakerView} disabled={onBackup} onClick={() => setSpeakerView(!speakerView)} />
        <ToolButton label={t("room.more")} icon={<Ellipsis className={icon} />} active={panel === "more"} badge={moderator && waiting.length ? waiting.length : 0} onClick={() => toggle("more")} />
        <ToolButton label={t("meeting.leave")} icon={<PhoneOff className={icon} />} danger onClick={() => void leave()} />
      </nav>
      <HandToasts alerts={alerts.alerts} people={admitted} dismiss={alerts.dismiss} />
    </div>
  );
}

function Device({ kind, label }: { kind: MediaDeviceKind; label: string }) {
  const { devices, activeDeviceId, setActiveMediaDevice } = useMediaDeviceSelect({ kind });
  if (!devices.length) return null;
  return (
    <label className="grid gap-1 text-sm">{label}
      <select value={activeDeviceId} onChange={(e) => { setActiveMediaDevice(e.target.value).catch(() => {}); }} className="h-11 min-w-0 rounded-xl border border-border bg-background px-2">
        {devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || d.deviceId}</option>)}
      </select>
    </label>
  );
}
