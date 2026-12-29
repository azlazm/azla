"use client";

import { useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { dayKey, monthCells } from "@/lib/calendar";
import { useI18n } from "@/lib/i18n/provider";
import { deviceZone } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const noop = () => () => {};

/** This month at a glance, with the days that have a scheduled meeting marked. */
export function Calendar({ starts }: { starts: string[] }) {
  const { t, locale } = useI18n();
  const [shift, setShift] = useState(0);
  // "Today" depends on the device clock, so it is known only in the browser.
  const today = useSyncExternalStore(noop, () => dayKey(new Date(), deviceZone()), () => "");
  if (!today) return <div className="h-72 rounded-2xl border border-border bg-surface" aria-hidden />;
  const [year, month] = today.split("-").map(Number);
  const shown = new Date(Date.UTC(year, month - 1 + shift, 1));
  const marked = new Set(starts.map((s) => dayKey(s, deviceZone())));
  // Calendar days carry no time, so they are formatted in the same fixed zone they were built in.
  const format = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleDateString(locale, { ...options, timeZone: "UTC" });
  return (
    <section aria-label={t("dash.calendar")} className="w-full max-w-sm justify-self-center rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="icon" aria-label={t("common.previous")} onClick={() => setShift(shift - 1)}><ChevronLeft className="size-4 rtl:rotate-180" aria-hidden /></Button>
        <h2 className="text-sm font-semibold">{format(shown, { month: "long", year: "numeric" })}</h2>
        <Button type="button" variant="ghost" size="icon" aria-label={t("common.next")} onClick={() => setShift(shift + 1)}><ChevronRight className="size-4 rtl:rotate-180" aria-hidden /></Button>
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1 text-center text-xs">
        {/* 5 January 2026 was a Monday. */}
        {Array.from({ length: 7 }, (_, i) => <span key={i} className="text-muted-foreground">{format(new Date(Date.UTC(2026, 0, 5 + i)), { weekday: "narrow" })}</span>)}
        {monthCells(shown.getUTCFullYear(), shown.getUTCMonth()).map((day, i) => day === null ? <span key={i} /> : (
          <span key={day} aria-current={day === today ? "date" : undefined}
            aria-label={marked.has(day) ? `${Number(day.slice(8))}, ${t("meeting.upcoming")}` : undefined}
            className={cn("relative grid aspect-square place-items-center rounded-full", day === today && "az-gradient font-bold", marked.has(day) && day !== today && "bg-teal/15 font-semibold text-teal")}>
            {Number(day.slice(8)).toLocaleString(locale)}
            {marked.has(day) && <span aria-hidden className="absolute bottom-0.5 size-1 rounded-full bg-current" />}
          </span>
        ))}
      </div>
    </section>
  );
}
