"use client";

import { startTransition, useActionState } from "react";
import { publishAnnouncement } from "@/lib/admin/moderation";
import type { Announcement } from "@/lib/admin/types";
import { useI18n } from "@/lib/i18n/provider";
import { FormMessage } from "@/components/auth/forms";
import { LocalTime } from "@/components/meetings/common";
import { Button } from "@/components/ui/button";
import { AdminShell } from "./shell";

const control = "w-full rounded-xl border border-border bg-background px-3 py-2";

export function AnnouncementsView({ items }: { items: Announcement[] | null }) {
  const { t, locale } = useI18n();
  const [state, run, pending] = useActionState(publishAnnouncement, {});
  return (
    <AdminShell current="announcements">
      <form className="grid max-w-xl gap-3 rounded-2xl border border-border p-4 text-sm" onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        if (window.confirm(t("announce.confirm"))) startTransition(() => run(data));
      }}>
        <h1 className="text-lg font-semibold">{t("announce.new")}</h1>
        <p className="text-muted-foreground">{t("announce.hint")}</p>
        <label className="grid gap-1">{t("announce.title")}<input name="title" minLength={3} maxLength={120} required dir="auto" className={control} /></label>
        <label className="grid gap-1">{t("announce.message")}<textarea name="message" rows={4} minLength={3} maxLength={1000} required dir="auto" className={control} /></label>
        <label className="grid gap-1">{t("announce.link")}<input name="link" maxLength={200} placeholder="/premium" dir="ltr" className={control} /></label>
        <label className="grid gap-1">{t("announce.audience")}
          <select name="audience" className={control}><option value="all">{t("announce.all")}</option><option value="premium">{t("announce.premium")}</option></select>
        </label>
        <Button type="submit" disabled={pending}>{t("announce.publish")}</Button>
        <FormMessage state={state} />
      </form>
      {!items ? <p role="alert" className="text-red-500">{t("auth.failed")}</p> : (
        <ul className="grid gap-3">
          {items.map((a) => (
            <li key={a.id} className="rounded-2xl border border-border p-4 text-sm">
              <p className="break-words font-semibold" dir="auto">{a.title}</p>
              <p className="whitespace-pre-line break-words" dir="auto">{a.message}</p>
              <p className="text-muted-foreground"><LocalTime value={a.created_at} /> · {t(a.audience === "all" ? "announce.all" : "announce.premium")} · {t("announce.recipients")}: {a.recipients.toLocaleString(locale)}</p>
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
