"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { RoomEvent, type Room } from "livekit-client";
import { Minus, Plus, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { locales } from "@/lib/i18n/locales";
import { addLine, captionSizes, speechLanguages, type Line } from "@/lib/meetings/captions";
import type { Signal, SignalBody } from "@/lib/meetings/signals";
import { useSpeech } from "@/lib/meetings/use-speech";

const sizeListeners = new Set<() => void>();
let chosenSize = 1;
const readSize = () => {
  try {
    const saved = Number(localStorage.getItem("azla.captionSize") ?? chosenSize);
    return captionSizes[saved] ? saved : 1;
  } catch {
    return chosenSize;
  }
};
const watchSize = (notify: () => void) => { sizeListeners.add(notify); return () => { sizeListeners.delete(notify); }; };
function saveSize(next: number) {
  chosenSize = Math.min(captionSizes.length - 1, Math.max(0, next));
  try { localStorage.setItem("azla.captionSize", String(chosenSize)); } catch {}
  sizeListeners.forEach((notify) => notify());
}

/** Caption text and who wants it. Declared before the message channel, which feeds `receive`. */
export function useCaptionFeed() {
  const [show, setShow] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [readers, setReaders] = useState<string[]>([]);
  const count = useRef(0);
  const add = useCallback((user: string, text: string, final: boolean) => {
    count.current += 1;
    setLines((now) => addLine(now, { key: `${count.current}`, user, text, final, at: Date.now() }));
  }, []);
  const receive = useCallback((signal: Signal, sender: string) => {
    if (signal.type === "caption") add(sender, signal.text, signal.final);
    else if (signal.type === "captions_wanted")
      setReaders((now) => (signal.on ? [...now.filter((id) => id !== sender), sender] : now.filter((id) => id !== sender)));
  }, [add]);
  // Old lines leave the screen.
  useEffect(() => {
    const id = setInterval(() => setLines((now) => (now.some((l) => Date.now() - l.at > 15000) ? now.filter((l) => Date.now() - l.at <= 15000) : now)), 3000);
    return () => clearInterval(id);
  }, []);
  return { show, setShow, lines, readers, setReaders, add, receive };
}

type Options = {
  room: Room; feed: ReturnType<typeof useCaptionFeed>; publish: (body: SignalBody) => unknown;
  userId: string; available: boolean; micOn: boolean;
};

/** Sharing this person's speech. Off until they agree, and only while their microphone is on. */
export function useCaptions({ room, feed, publish, userId, available, micOn }: Options) {
  const { locale } = useI18n();
  const [share, setShare] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [language, setLanguage] = useState<string | null>(null);
  const chosen = language ?? speechLanguages[locale];
  const { show, readers, setReaders, add } = feed;
  const sentAt = useRef(0);

  // Say that captions are wanted, and repeat it for people who arrive later.
  useEffect(() => {
    if (!show || !available) return;
    const announce = () => publish({ type: "captions_wanted", on: true });
    announce();
    const later = () => { setTimeout(announce, 1500); };
    room.on(RoomEvent.ParticipantConnected, later);
    return () => {
      room.off(RoomEvent.ParticipantConnected, later);
      publish({ type: "captions_wanted", on: false });
    };
  }, [show, available, publish, room]);

  useEffect(() => {
    const left = (participant: { identity: string }) => setReaders((now) => now.filter((id) => id !== participant.identity));
    room.on(RoomEvent.ParticipantDisconnected, left);
    return () => { room.off(RoomEvent.ParticipantDisconnected, left); };
  }, [room, setReaders]);

  const speech = useSpeech(share && available && micOn && (show || readers.length > 0), chosen, (text, final) => {
    add(userId, text, final);
    // Unfinished text is sent at most a few times a second.
    if (!final && Date.now() - sentAt.current < 400) return;
    sentAt.current = Date.now();
    publish({ type: "caption", text, final });
  });

  return { share, setShare, language: chosen, setLanguage, speech, asked: available && !share && !declined && readers.length > 0, decline: () => setDeclined(true) };
}

type Captions = ReturnType<typeof useCaptions>;

const problemKey = ({ supported, failed }: Captions["speech"]) => !supported ? "cc.unsupported" as const
  : failed === "not-allowed" || failed === "service-not-allowed" ? "cc.denied" as const
  : failed === "language-not-supported" ? "cc.language" as const : failed ? "cc.failed" as const : null;

/**
 * Asks a speaker whether to share their speech when someone else is reading captions, and afterwards
 * keeps saying that it is being shared while their own caption strip is closed.
 */
export function CaptionRequest({ captions, name, open }: { captions: Captions; name: string; open: boolean }) {
  const { t } = useI18n();
  if (captions.share && !open) {
    const problem = problemKey(captions.speech);
    return (
      <div role="status" className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-border px-3 py-1 text-xs">
        <span className={problem ? "text-warning" : ""}>{t(problem ?? "cc.sharing")}</span>
        {captions.speech.failed && <button type="button" className="min-h-11 underline" onClick={captions.speech.retry}>{t("cc.retry")}</button>}
        <button type="button" className="min-h-11 rounded-full border border-border px-4" onClick={() => captions.setShare(false)}>{t("cc.stop")}</button>
      </div>
    );
  }
  if (!captions.asked || !captions.speech.supported) return null;
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-border px-3 py-2 text-sm">
      <span><strong>{name}</strong> {t("cc.asked")} <span className="text-muted-foreground">{t("cc.privacy")}</span></span>
      <button type="button" className="min-h-11 rounded-full bg-foreground px-4 text-background" onClick={() => captions.setShare(true)}>{t("cc.shareYes")}</button>
      <button type="button" className="min-h-11 rounded-full border border-border px-4" onClick={captions.decline}>{t("cc.shareNo")}</button>
    </div>
  );
}

/** Its own strip between the video and the controls, so it covers neither. */
export function CaptionBar({ captions, lines, nameOf, micOn, onClose }: {
  captions: Captions; lines: Line[]; nameOf: (user: string) => string; micOn: boolean; onClose: () => void;
}) {
  const { t } = useI18n();
  const size = useSyncExternalStore(watchSize, readSize, () => 1);
  const { speech, share } = captions;
  const button = "grid size-11 shrink-0 place-items-center rounded-full hover:bg-muted disabled:opacity-40";
  const problem = problemKey(speech);
  return (
    <section aria-label={t("cc.title")} className="flex max-h-[40%] shrink-0 flex-col border-t border-border">
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 text-xs">
        <label className="flex min-h-11 items-center gap-2" title={t("cc.privacy")}>
          <input type="checkbox" className="size-5" checked={share && speech.supported} disabled={!speech.supported} onChange={(e) => captions.setShare(e.target.checked)} />{t("cc.share")}
        </label>
        {share && speech.supported && (
          <select aria-label={t("cc.spoken")} title={t("cc.spoken")} value={captions.language} onChange={(e) => captions.setLanguage(e.target.value)} className="h-9 rounded-lg border border-border bg-background px-2">
            {locales.map(({ code, label }) => <option key={code} value={speechLanguages[code]}>{label}</option>)}
          </select>
        )}
        <span className="ms-auto flex items-center">
          <button type="button" className={button} aria-label={t("cc.smaller")} title={t("cc.smaller")} disabled={size === 0} onClick={() => saveSize(size - 1)}><Minus className="size-4" /></button>
          <span aria-hidden className="font-semibold">A</span>
          <button type="button" className={button} aria-label={t("cc.larger")} title={t("cc.larger")} disabled={size === captionSizes.length - 1} onClick={() => saveSize(size + 1)}><Plus className="size-4" /></button>
          <button type="button" className={button} aria-label={t("cc.off")} title={t("cc.off")} onClick={onClose}><X className="size-4" /></button>
        </span>
      </div>
      {problem && (
        <p role="alert" className="px-3 pb-1 text-xs text-warning">{t(problem)}
          {speech.failed && <button type="button" className="ms-2 underline" onClick={speech.retry}>{t("cc.retry")}</button>}
        </p>
      )}
      {share && speech.supported && !micOn && <p className="px-3 pb-1 text-xs text-muted-foreground">{t("cc.muted")}</p>}
      <div aria-live="polite" className={`min-h-12 flex-1 overflow-y-auto px-3 pb-2 leading-snug ${captionSizes[size]}`} ref={(box) => { if (box) box.scrollTop = box.scrollHeight; }}>
        {lines.length === 0 ? <p className="text-sm text-muted-foreground">{t("cc.waiting")}</p>
          : lines.map((line) => <p key={line.key} dir="auto" className={line.final ? "" : "opacity-70"}><strong>{nameOf(line.user)}:</strong> {line.text}</p>)}
      </div>
    </section>
  );
}
