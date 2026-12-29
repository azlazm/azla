"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n/provider";
import type { MeetingRow, Person } from "@/lib/meetings/types";
import { buttonVariants } from "@/components/ui/button";
import { LocalTime, meetingTitle } from "./common";
import { ReportForm } from "./report-form";

/** The same report form as inside a meeting, for reporting afterwards. */
export function ReportsPage({ meetings, selected, people }: { meetings: MeetingRow[]; selected: string | null; people: Person[] }) {
  const { t } = useI18n();
  return (
    <div className="grid max-w-2xl gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("admin.reports")}</h1>
      <p className="text-muted-foreground">{t("userReport.pick")}</p>
      {!meetings.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-muted-foreground">{t("meeting.none")}</p> : (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {meetings.map((m) => (
            <li key={m.id} className="grid gap-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words font-medium">{meetingTitle(m.title, t)}</p>
                  <p className="text-xs text-muted-foreground"><LocalTime value={m.starts_at ?? m.created_at} /> · {m.code}</p>
                </div>
                <Link href={`/app/reports?meeting=${m.id}`} scroll={false} aria-current={selected === m.id ? "true" : undefined}
                  className={buttonVariants({ variant: selected === m.id ? "default" : "outline" })}>{t("userReport.title")}</Link>
              </div>
              {selected === m.id && <ReportForm key={m.id} meeting={m.id} people={people} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
