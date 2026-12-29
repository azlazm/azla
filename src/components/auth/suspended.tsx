"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { signOut } from "@/lib/auth/actions";
import { useI18n } from "@/lib/i18n/provider";
import { AppealForm } from "@/components/account/appeal-form";
import { statusText, statusTitle, StatusFacts } from "@/components/account/details";
import { useAccountStatus } from "@/components/account/use-status";
import { LocalTime } from "@/components/meetings/common";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/preferences";
import { Logo } from "@/components/site-header";
import { Button, buttonVariants } from "@/components/ui/button";

/** The status page: the one place a restricted account can use. */
export function Suspended() {
  const { t } = useI18n();
  const { ready, userId, status, failed, refresh } = useAccountStatus(true);
  // Kept here because the form is gone once the appeal is open.
  const [sent, setSent] = useState(false);
  const onSent = useCallback(() => { setSent(true); refresh(); }, [refresh]);
  return (
    <main className="mx-auto grid min-h-dvh max-w-lg content-start gap-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Logo />
        <div className="flex flex-wrap items-center gap-2"><LanguageSwitcher /><ThemeSwitcher /></div>
      </div>
      {!ready ? <p role="status">{t("auth.wait")}</p> : !userId ? (
        <>
          <h1 className="text-3xl font-bold tracking-tight">{t("suspended.title")}</h1>
          <p>{t("acct.signInToSee")}</p>
          <Link href="/sign-in" className={buttonVariants()}>{t("nav.signIn")}</Link>
        </>
      ) : !status ? (
        <>
          <p role="alert">{t("auth.failed")}</p>
          <Button type="button" onClick={refresh}>{t("common.retry")}</Button>
          <form action={signOut}><Button type="submit" variant="outline">{t("account.signOut")}</Button></form>
        </>
      ) : (
        <>
          <h1 className="text-3xl font-bold tracking-tight">{t(statusTitle[status.state])}</h1>
          <p>{t(statusText[status.state])}</p>
          <StatusFacts status={status} />
          {failed && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{t("auth.failed")}</p>}
          {sent && <p role="status" className="rounded-xl border border-border p-3 text-sm">{t("appeal.sent")}</p>}
          {(status.state === "suspended" || status.state === "banned") && (
            status.can_appeal ? <AppealForm status={status} userId={userId} onSent={onSent} />
              : <p role="status" className="rounded-xl border border-border p-3 text-sm">{t("appeal.alreadyOpen")}</p>
          )}
          {status.appeals.length > 0 && (
            <section className="grid gap-3">
              <h2 className="text-lg font-semibold">{t("appeal.history")}</h2>
              <ul className="grid gap-3">
                {status.appeals.map((a) => (
                  <li key={a.id} className="grid gap-1 rounded-2xl border border-border p-4 text-sm">
                    <p className="break-words font-semibold">#{a.id} · {a.subject}</p>
                    <p>{t(`appeal.status.${a.status}`)} · <LocalTime value={a.created_at} />{a.has_attachment && ` · ${t("appeal.attachment")}`}</p>
                    <p className="whitespace-pre-line break-words text-muted-foreground">{a.message}</p>
                    {a.admin_response && <p className="whitespace-pre-line break-words"><strong>{t("appeal.response")}:</strong> {a.admin_response}</p>}
                    {a.reviewed_at && <p className="text-muted-foreground">{t("appeal.reviewedOn")}: <LocalTime value={a.reviewed_at} /></p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="flex flex-wrap gap-2">
            {(status.state === "active" || status.state === "under_review") && <Link href="/app" className={buttonVariants()}>{t("app.home")}</Link>}
            <form action={signOut}><Button type="submit" variant="outline">{t("account.signOut")}</Button></form>
          </div>
        </>
      )}
    </main>
  );
}
