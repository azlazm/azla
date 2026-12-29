"use client";

import { useActionState } from "react";
import { saveVideo } from "@/lib/admin/video";
import { useI18n } from "@/lib/i18n/provider";
import { videoModes, type VideoSettings } from "@/lib/video/types";
import { FormMessage } from "@/components/auth/forms";
import { Button } from "@/components/ui/button";
import { AdminShell } from "./shell";

type Props = { settings: VideoSettings | null; missing: string[]; livekit: boolean };
const field = "h-11 w-full rounded-xl border border-border bg-background px-3";
const card = "grid content-start gap-3 rounded-2xl border border-border p-4";

export function VideoView(props: Props) {
  return <AdminShell current="video"><Content {...props} /></AdminShell>;
}

function Content({ settings, missing, livekit }: Props) {
  const { t, locale } = useI18n();
  const [state, run, pending] = useActionState(saveVideo, {});
  if (!settings) return <p role="alert" className="text-red-500">{t("auth.failed")}</p>;
  const n = (value: number) => value.toLocaleString(locale);
  const livekitUp = livekit && !settings.unavailable;
  const near = settings.livekitUsed * 100 >= settings.livekitLimit * settings.threshold;
  const current = settings.enabled && missing.length === 0 && settings.hmsUsed < settings.hmsLimit
    && (settings.mode === "hms" || (settings.mode === "auto" && (settings.unavailable || near))) ? "100ms" : "LiveKit";
  const numbers = [
    ["threshold", "video.threshold", settings.threshold, 100],
    ["livekitLimit", "video.livekitLimit", settings.livekitLimit, undefined],
    ["hmsLimit", "video.hmsLimit", settings.hmsLimit, undefined],
  ] as const;
  return (
    <div className="grid gap-4 text-sm md:grid-cols-2">
      <section className={card}>
        <h1 className="text-lg font-semibold">{t("video.nav")}</h1>
        <p>{t("video.current")}: <strong>{current}</strong></p>
        <p>LiveKit: <strong className={livekitUp ? "text-success" : "text-warning"}>{t(livekitUp ? "video.available" : "video.unavailable")}</strong></p>
        <p>100ms: <strong>{t(missing.length ? "video.missing" : "video.configured")}</strong>{missing.length > 0 && <span className="block break-all font-mono text-xs" dir="ltr">{missing.join(", ")}</span>}</p>
        <p>LiveKit: <strong>{n(settings.livekitUsed)} / {n(settings.livekitLimit)}</strong> ({t("video.estimate")})</p>
        <p>100ms: <strong>{n(settings.hmsUsed)} / {n(settings.hmsLimit)}</strong> ({t("video.estimate")})</p>
        <p>{t("video.active")}: LiveKit {n(settings.active.livekit)} · 100ms {n(settings.active.hms)}</p>
      </section>
      <form action={run} className={card}>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="enabled" className="size-5" defaultChecked={settings.enabled} />{t("video.enable")}</label>
        <label className="grid gap-1">{t("video.mode")}
          <select name="mode" defaultValue={settings.mode} className={field}>{videoModes.map((mode) => <option key={mode} value={mode}>{t(`video.mode.${mode}`)}</option>)}</select>
        </label>
        {numbers.map(([name, label, value, max]) => (
          <label key={name} className="grid gap-1">{t(label)}<input type="number" name={name} min={1} max={max} required defaultValue={value} className={field} /></label>
        ))}
        {([["livekitUsed", "video.livekitUsed"], ["hmsUsed", "video.hmsUsed"]] as const).map(([name, label]) => (
          <label key={name} className="grid gap-1">{t(label)}<input type="number" name={name} min={0} className={field} /></label>
        ))}
        <p className="text-xs text-muted-foreground">{t("video.usedHint")}</p>
        <p className="text-xs text-muted-foreground">{t("video.costWarning")}</p>
        <Button type="submit" disabled={pending}>{t(pending ? "auth.wait" : "maint.save")}</Button>
        <FormMessage state={state} />
      </form>
      <section className={`${card} md:col-span-2`}>
        <h2 className="font-semibold">{t("video.history")}</h2>
        {settings.events.length === 0 && <p className="text-muted-foreground">{t("video.noHistory")}</p>}
        <ul className="divide-y divide-border">
          {settings.events.map((event, i) => (
            <li key={i} className="flex flex-wrap gap-2 py-2">
              <time className="text-muted-foreground" dateTime={event.at} suppressHydrationWarning>{new Date(event.at).toLocaleString(locale)}</time>
              <span className={event.kind.includes("unavailable") ? "text-red-500" : ""}>{t(`video.event.${event.kind}` as Parameters<typeof t>[0])}</span>
              {event.title && <span dir="auto">{event.title}</span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
