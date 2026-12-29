"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { reviewAppeal } from "@/lib/admin/appeals";
import { appealStatuses, type AccountState, type AppealStatus } from "@/lib/appeals/schema";
import { useI18n } from "@/lib/i18n/provider";
import { statusTitle } from "@/components/account/details";
import { FormMessage } from "@/components/auth/forms";
import { LocalTime } from "@/components/meetings/common";
import { Button, buttonVariants } from "@/components/ui/button";
import { Pager } from "./pager";
import { AdminShell } from "./shell";

const control = "min-h-11 min-w-0 rounded-xl border border-border bg-background px-3";
const card = "rounded-2xl border border-border p-4";

export type AdminAppeal = {
  id: number; user_id: string; name: string | null; email: string | null; subject: string; message: string; attachment_path: string | null;
  status: AppealStatus; admin_response: string | null; reviewed_at: string | null; reviewer: string | null; created_at: string;
  account_status_at_submission: AccountState; account_state: AccountState; restriction_reason: string | null; super_only: boolean;
};
type Query = { q: string; status: AppealStatus | null; sort: "newest" | "oldest" };

export function AppealsView({ data, page, q, status, sort }: Query & { data: { total: number; rows: AdminAppeal[] } | null; page: number }) {
  const { t } = useI18n();
  const to = (p: number) => `/admin/appeals?${new URLSearchParams({ q, status: status ?? "", sort, page: String(p) })}`;
  return (
    <AdminShell current="appeals">
      <form action="/admin/appeals" className="flex flex-wrap gap-2 text-sm">
        <input name="q" defaultValue={q} aria-label={t("appeal.search")} placeholder={t("appeal.search")} className={`${control} flex-1`} />
        <select name="status" defaultValue={status ?? ""} aria-label={t("users.state")} className={control}>
          <option value="">{t("appeal.all")}</option>
          {appealStatuses.map((s) => <option key={s} value={s}>{t(`appeal.status.${s}`)}</option>)}
        </select>
        <select name="sort" defaultValue={sort} aria-label={t("appeal.sort")} className={control}>
          <option value="newest">{t("appeal.newest")}</option>
          <option value="oldest">{t("appeal.oldest")}</option>
        </select>
        <Button type="submit">{t("appeal.find")}</Button>
      </form>
      {!data ? <p role="alert" className="text-red-500">{t("auth.failed")}</p>
        : !data.rows.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-muted-foreground">{t("appeal.none")}</p>
        : (
          <ul className="grid gap-3">
            {data.rows.map((a) => (
              <li key={a.id} className={`${card} grid gap-1 text-sm`}>
                <p className="break-words font-semibold">#{a.id} · {a.subject}</p>
                <p className="break-words">{a.name ?? "–"} · {a.email ?? "–"}</p>
                <p className="text-muted-foreground">{t(statusTitle[a.account_state])} · {t(`appeal.status.${a.status}`)} · <LocalTime value={a.created_at} />{a.reviewer && ` · ${t("userReport.reviewedBy")} ${a.reviewer}`}</p>
                <p className="line-clamp-2 break-words">{a.message}</p>
                <Link href={`/admin/appeals/${a.id}`} className={`${buttonVariants({ variant: "outline" })} justify-self-start`}>{t("appeal.open")}</Link>
              </li>
            ))}
          </ul>
        )}
      {data && <Pager page={page} total={data.total} href={to} />}
    </AdminShell>
  );
}

export function AppealDetail({ appeal: a, evidence, canDecide }: { appeal: AdminAppeal; evidence: string | null; canDecide: boolean }) {
  const { t } = useI18n();
  const [state, run, pending] = useActionState(reviewAppeal, {});
  const open = a.status === "pending" || a.status === "under_review";
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    const status = data.get("status");
    if (status !== "under_review" && !window.confirm(t(status === "approved" ? "appeal.confirmApprove" : "appeal.confirmReject"))) return;
    startTransition(() => run(data));
  }
  return (
    <AdminShell current="appeals">
      <Link href="/admin/appeals" className="justify-self-start underline underline-offset-4">{t("appeal.title")}</Link>
      <article className={`${card} grid gap-3 text-sm`}>
        <h1 className="break-words text-xl font-bold">#{a.id} · {a.subject}</h1>
        <p className="break-words">{a.name ?? "–"} · {a.email ?? "–"}</p>
        <p>{t("users.state")}: {t(statusTitle[a.account_state])} · {t("appeal.atSubmission")}: {t(statusTitle[a.account_status_at_submission])}</p>
        {a.restriction_reason && <p className="break-words">{t("users.reason")}: {a.restriction_reason}</p>}
        <p className="text-muted-foreground">{t("appeal.date")}: <LocalTime value={a.created_at} /></p>
        <p className="whitespace-pre-line break-words">{a.message}</p>
        {a.attachment_path && (evidence
          ? <a href={evidence} target="_blank" rel="noreferrer" className="justify-self-start underline underline-offset-4">{t("appeal.evidence")}</a>
          : <p role="alert" className="text-red-500">{t("auth.failed")}</p>)}
        <Link href={`/admin/users/${a.user_id}`} className="justify-self-start underline underline-offset-4">{t("admin.users")}</Link>
      </article>
      <section className={`${card} grid gap-3 text-sm`}>
        <p className="font-semibold">{t(`appeal.status.${a.status}`)}</p>
        {a.reviewed_at && <p className="text-muted-foreground">{t("userReport.reviewedBy")} {a.reviewer ?? "–"} · <LocalTime value={a.reviewed_at} /></p>}
        {!open && a.admin_response && <p className="whitespace-pre-line break-words">{t("appeal.response")}: {a.admin_response}</p>}
        {open && !canDecide && <p role="status">{t("appeal.superOnly")}</p>}
        {open && canDecide && (
          <form onSubmit={submit} className="grid gap-3">
            <input type="hidden" name="id" value={a.id} />
            <label className="grid gap-1">{t("appeal.response")}
              <textarea name="response" rows={4} maxLength={2000} defaultValue={a.admin_response ?? ""} className={`${control} py-2`} />
              <span className="text-muted-foreground">{t("appeal.responseVisible")}</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {a.status === "pending" && <Button type="submit" name="status" value="under_review" variant="outline" disabled={pending}>{t("appeal.markReview")}</Button>}
              <Button type="submit" name="status" value="approved" disabled={pending}>{t("appeal.approve")}</Button>
              <Button type="submit" name="status" value="rejected" variant="outline" disabled={pending}>{t("appeal.reject")}</Button>
            </div>
          </form>
        )}
        <FormMessage state={state} />
      </section>
    </AdminShell>
  );
}
