"use client";

import { useActionState, useState } from "react";
import { saveVideo } from "@/lib/admin/video";
import { summarise, usagePeriod } from "@/lib/admin/usage";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { FormMessage } from "@/components/auth/forms";
import { Button } from "@/components/ui/button";
import { AdminShell } from "./shell";
import { LiveKitUsageReport } from "./livekit-report";
import type { LiveKitReport } from "@/lib/admin/livekit-report";

export type VideoStatus = {
  enabled: boolean; livekitLimit: number; reserve: number; livekitUsed: number; usageKnown: boolean; backupLimit: number; backupUsed: number;
  events: { at: string; state: string; title: string | null }[];
  // Present once migration 0032 has run.
  livekitConfirmed?: number | null; livekitConfirmedAt?: string | null; livekitCounted?: number; trackingSince?: string;
};
type Props = { status: VideoStatus | null; missing: string[]; report: LiveKitReport | null };
const field = "h-11 w-full rounded-xl border border-border bg-background px-3";
const card = "grid content-start gap-3 rounded-2xl border border-border p-4";

export function VideoView(props: Props) {
  return <AdminShell current="video"><Content {...props} /></AdminShell>;
}

function Content({ status, missing, report }: Props) {
  const { t, locale } = useI18n();
  const [state, run, pending] = useActionState(saveVideo, {});
  const [period] = useState(() => usagePeriod(new Date()));
  if (!status) return <p role="alert" className="text-red-500">{t("auth.failed")}</p>;
  const n = (value: number) => value.toLocaleString(locale);
  const day = (date: Date) => date.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const range = `${day(period.start)} – ${day(period.end)} (UTC)`;
  const usage = summarise(status);
  const detailed = status.livekitCounted !== undefined;
  const row = (label: MessageKey, value: string) => <div className="flex justify-between gap-3"><dt>{t(label)}</dt><dd className="text-end font-semibold">{value}</dd></div>;
  return (
    <div className="grid gap-4 text-sm md:grid-cols-2">
      <section className={card}>
        <h1 className="text-lg font-semibold">{t("video.nav")}</h1>
        <div className="grid gap-1">
          <h2 className="font-semibold">LiveKit</h2>
          <p className="text-xs text-muted-foreground">{t("hook.failoverNote")}</p>
          <p className="text-xs text-muted-foreground" suppressHydrationWarning>{t("usage.period")}: {range}. {t("usage.resets")} {day(period.reset)}, 00:00 UTC.</p>
          <dl className="grid gap-1">
            {detailed && row("usage.confirmed", usage.confirmed === null ? t("usage.none") : n(usage.confirmed))}
            {detailed && row("usage.counted", `${n(usage.counted ?? 0)} (${t("video.estimate")})`)}
            {row("usage.total", `${n(usage.total)} / ${n(status.livekitLimit)} (${t("video.estimate")})`)}
            {row("usage.remaining", usage.remaining === null ? t("usage.unknown") : `${n(usage.remaining)} (${t("video.estimate")})`)}
          </dl>
          {status.livekitConfirmedAt && <p className="text-xs text-muted-foreground" suppressHydrationWarning>{t("usage.confirmedAt")} {new Date(status.livekitConfirmedAt).toLocaleString(locale)}</p>}
          {!detailed && <p className="text-xs text-warning">{t("usage.needsUpdate")}</p>}
          <p className="text-xs text-muted-foreground">{t("usage.noSync")}</p>
        </div>
        <p>Digital Samba: <strong>{n(status.backupUsed)} / {n(status.backupLimit)}</strong> ({t("video.estimate")})</p>
        <p>Digital Samba: <strong>{t(missing.length ? "video.missing" : "video.configured")}</strong>
          {missing.length > 0 && <span className="block break-all font-mono text-xs" dir="ltr">{missing.join(", ")}</span>}</p>
        {!status.usageKnown && <p role="alert" className="text-warning">{t("video.usageUnknown")}</p>}
      </section>
      <form action={run} className={card}>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="enabled" className="size-5" defaultChecked={status.enabled} />{t("video.enable")}</label>
        {([["livekitLimit", "video.livekitLimit", status.livekitLimit, 1], ["reserve", "video.reserve", status.reserve, 0], ["backupLimit", "video.backupLimit", status.backupLimit, 1]] as const).map(([name, label, value, min]) => (
          <label key={name} className="grid gap-1">{t(label)}<input type="number" name={name} min={min} required defaultValue={value} className={field} /></label>
        ))}
        {([["livekitUsed", "video.livekitUsed"], ["backupUsed", "video.backupUsed"]] as const).map(([name, label]) => (
          <label key={name} className="grid gap-1">{t(label)}<input type="number" name={name} min={0} className={field} /></label>
        ))}
        <label className="flex min-h-11 items-start gap-3"><input type="checkbox" name="monthConfirmed" className="mt-1 size-5 shrink-0" /><span suppressHydrationWarning>{t("usage.confirm")} {range}</span></label>
        <p className="text-xs text-muted-foreground">{t("video.usedHint")}</p>
        <Button type="submit" disabled={pending}>{t(pending ? "auth.wait" : "maint.save")}</Button>
        <FormMessage state={state} />
      </form>
      <LiveKitUsageReport report={report} className={`${card} md:col-span-2`} />
      <section className={`${card} md:col-span-2`}>
        <h2 className="font-semibold">{t("video.history")}</h2>
        {status.events.length === 0 && <p className="text-muted-foreground">{t("video.noHistory")}</p>}
        <ul className="divide-y divide-border">
          {status.events.map((event, i) => (
            <li key={i} className="flex flex-wrap gap-2 py-2">
              <time className="text-muted-foreground" dateTime={event.at} suppressHydrationWarning>{new Date(event.at).toLocaleString(locale)}</time>
              <span className={event.state === "FAILOVER_FAILED" ? "text-red-500" : ""}>{t(`video.state.${event.state}` as MessageKey)}</span>
              {event.title && <span dir="auto">{event.title}</span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
