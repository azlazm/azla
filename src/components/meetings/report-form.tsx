"use client";

import { startTransition, useActionState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { submitReport } from "@/lib/meetings/report";
import { reportReasons } from "@/lib/meetings/report-schema";
import type { Person } from "@/lib/meetings/types";
import { FormMessage } from "@/components/auth/forms";
import { Button } from "@/components/ui/button";

const control = "w-full rounded-xl border border-border bg-background px-3 py-2";

export function ReportForm({ meeting, people }: { meeting: string; people: Person[] }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(submitReport, {});
  return (
    <details className="rounded-xl border border-border p-3">
      <summary className="cursor-pointer text-sm font-semibold">{t("userReport.title")}</summary>
      {/* Submitting this way keeps the text if the server refuses it. */}
      <form className="mt-3 grid gap-3 text-sm" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }}>
        <input type="hidden" name="meeting" value={meeting} />
        <label className="grid gap-1">{t("userReport.person")}
          <select name="user" className={control} defaultValue="">
            <option value="">{t("userReport.wholeMeeting")}</option>
            {people.map((p) => <option key={p.user_id} value={p.user_id}>{p.display_name}</option>)}
          </select>
        </label>
        <label className="grid gap-1">{t("userReport.reason")}
          <select name="reason" className={control} defaultValue="other">
            {reportReasons.map((r) => <option key={r} value={r}>{t(`userReport.reason.${r}`)}</option>)}
          </select>
        </label>
        <label className="grid gap-1">{t("userReport.description")}
          <textarea name="description" rows={3} minLength={10} maxLength={1000} required className={control} />
        </label>
        <Button type="submit" variant="outline" disabled={pending}>{t("userReport.send")}</Button>
        <FormMessage state={state} />
      </form>
    </details>
  );
}
