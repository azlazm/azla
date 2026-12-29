"use client";

import { formatTime } from "@/lib/time";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { handKey, type Hand } from "@/lib/meetings/hands";
import type { Person } from "@/lib/meetings/types";
import { Button } from "@/components/ui/button";

const changed = "azla-pref";
function subscribe(update: () => void) {
  window.addEventListener(changed, update);
  return () => window.removeEventListener(changed, update);
}
function read(key: string) {
  try { return localStorage.getItem(key) !== "off"; } catch { return true; }
}

/** An on/off preference kept in this browser. On by default. */
function usePref(key: string) {
  const value = useSyncExternalStore(subscribe, () => read(key), () => true);
  const set = (on: boolean) => {
    try { localStorage.setItem(key, on ? "on" : "off"); } catch { /* storage may be blocked */ }
    window.dispatchEvent(new Event(changed));
  };
  return [value, set] as const;
}

function beep() {
  try {
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.value = 0.08;
    tone.connect(volume).connect(audio.destination);
    tone.onended = () => { void audio.close(); };
    tone.start();
    tone.stop(audio.currentTime + 0.2);
  } catch { /* sound is optional */ }
}

const time = (value: string, locale: string) => formatTime(value, locale, true);

/** Notifications for hosts and co-hosts. */
export function useHandAlerts(enabled: boolean) {
  const [alerts, setAlerts] = useState<Hand[]>([]);
  const [show, setShow] = usePref("azla.hand.notify");
  const [sound, setSound] = usePref("azla.hand.sound");
  const dismiss = useCallback((key: string) => setAlerts((now) => now.filter((hand) => handKey(hand) !== key)), []);
  const onRaised = useCallback((fresh: Hand[]) => {
    if (!enabled) return;
    if (sound) beep();
    if (!show) return;
    setAlerts((now) => [...now, ...fresh].slice(-4));
    fresh.forEach((hand) => setTimeout(() => dismiss(handKey(hand)), 8000));
  }, [enabled, show, sound, dismiss]);
  return { alerts, dismiss, onRaised, show, setShow, sound, setSound };
}

export function HandToasts({ alerts, people, dismiss }: { alerts: Hand[]; people: Person[]; dismiss: (key: string) => void }) {
  const { t, locale } = useI18n();
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 top-3 z-50 grid gap-2 sm:left-auto sm:w-80">
      {alerts.map((hand) => (
        <div key={handKey(hand)} className="pointer-events-auto flex items-center gap-3 rounded-2xl border-2 border-amber-400 bg-background p-3 text-sm shadow-lg">
          <span aria-hidden className="text-3xl">✋</span>
          <span className="min-w-0 flex-1">
            <strong className="block truncate">{people.find((p) => p.user_id === hand.user_id)?.display_name ?? "…"}</strong>
            {t("hands.raised")} · {time(hand.raised_at, locale)}
          </span>
          <button type="button" aria-label={t("hands.close")} className="px-2 text-lg" onClick={() => dismiss(handKey(hand))}>×</button>
        </div>
      ))}
    </div>
  );
}

type QueueProps = {
  hands: Hand[]; people: Person[]; webinar: boolean; disabled: boolean;
  onLower: (user: string) => void; onClear: () => void; onInvite: (user: string) => void;
  alerts: ReturnType<typeof useHandAlerts>;
};

/** The waiting line, oldest first. Shown to hosts and co-hosts. */
export function HandQueue({ hands, people, webinar, disabled, onLower, onClear, onInvite, alerts }: QueueProps) {
  const { t, locale } = useI18n();
  return (
    <section className="grid gap-2 rounded-2xl border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("hands.queue")} ({hands.length})</h2>
        {hands.length > 0 && <Button type="button" variant="outline" onClick={onClear}>{t("hands.clearAll")}</Button>}
      </div>
      {hands.length === 0 && <p className="text-sm text-muted-foreground">{t("hands.none")}</p>}
      <ol className="divide-y divide-border">
        {hands.map((hand, i) => {
          const person = people.find((p) => p.user_id === hand.user_id);
          return (
            <li key={hand.user_id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className="flex-1">{i + 1}. {person?.display_name ?? "…"} <span className="text-xs text-muted-foreground">{time(hand.raised_at, locale)}</span></span>
              {webinar && person?.role === "participant" && <Button type="button" variant="outline" disabled={disabled} onClick={() => onInvite(hand.user_id)}>{t("hands.invite")}</Button>}
              <Button type="button" variant="outline" onClick={() => onLower(hand.user_id)}>{t("chat.lowerHand")}</Button>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={alerts.show} onChange={(e) => alerts.setShow(e.target.checked)} />{t("hands.notify")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={alerts.sound} onChange={(e) => alerts.setSound(e.target.checked)} />{t("hands.sound")}</label>
      </div>
    </section>
  );
}
