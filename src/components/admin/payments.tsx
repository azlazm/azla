"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, useTransition } from "react";
import { reviewPayment, setCapacity, setPlan, setQris } from "@/lib/admin/premium";
import type { FormState } from "@/lib/auth/actions";
import { useI18n } from "@/lib/i18n/provider";
import { rupiah } from "@/lib/premium/money";
import { proofTypes, validImage } from "@/lib/premium/schema";
import type { Capacity, PaymentRow, Plan } from "@/lib/premium/types";
import { createClient } from "@/lib/supabase/client";
import { Field, FormMessage } from "@/components/auth/forms";
import { LocalTime } from "@/components/meetings/common";
import { Button, buttonVariants } from "@/components/ui/button";

const box = "grid gap-3 rounded-2xl border border-border p-4";
export const paymentFilters = ["pending", "approved", "rejected"] as const;

function PlanForm({ plan }: { plan: Plan }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(setPlan, {});
  return (
    <form onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }} className={box}>
      <input type="hidden" name="plan" value={plan.id} />
      <Field label={`${t(`premium.plan.${plan.id}`)} (Rp)`} name="price" inputMode="numeric" pattern="\d*" maxLength={9} defaultValue={plan.price_minor ?? ""} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={plan.is_active} />{t("pay.shown")}</label>
      <Button type="submit" disabled={pending}>{t("account.save")}</Button>
      <FormMessage state={state} />
    </form>
  );
}

function CapacityForm({ policy }: { policy: Capacity }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(setCapacity, {});
  return (
    <form onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }} className={box}>
      <input type="hidden" name="tier" value={policy.tier} />
      <Field label={t(`capacity.${policy.tier}`)} name="max" type="number" min={2} max={1000} defaultValue={policy.max_participants} required />
      <Button type="submit" disabled={pending}>{t("account.save")}</Button>
      <FormMessage state={state} />
    </form>
  );
}

function QrisForm({ url }: { url: string | null }) {
  const { t } = useI18n();
  const [state, setState] = useState<FormState>({});
  const [pending, start] = useTransition();
  function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!validImage(file, 2 * 1024 * 1024)) return setState({ message: "account.badImage" });
    if (!window.confirm(t("pay.qrisConfirm"))) return;
    start(async () => {
      const path = `${crypto.randomUUID()}.${proofTypes[file.type]}`;
      const done = await createClient().storage.from("qris").upload(path, file, { contentType: file.type });
      setState(done.error ? { message: "pay.uploadFailed" } : await setQris(path));
    });
  }
  return (
    <div className={box}>
      {/* eslint-disable-next-line @next/next/no-img-element -- current QRIS */}
      {url ? <img src={url} alt="QRIS" className="w-48 rounded-xl bg-white p-2" /> : <p className="text-muted-foreground">{t("pay.noQris")}</p>}
      <label className={`${buttonVariants({ variant: "outline" })} justify-self-start`}>
        {t(pending ? "auth.wait" : "pay.uploadQris")}
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} disabled={pending} className="sr-only" />
      </label>
      <FormMessage state={state} />
    </div>
  );
}

function Review({ row }: { row: PaymentRow }) {
  const { t, locale } = useI18n();
  const [state, action, pending] = useActionState(reviewPayment, {});
  function decide(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    if (window.confirm(t(data.get("decision") === "approve" ? "pay.confirmApprove" : "pay.confirmReject"))) startTransition(() => action(data));
  }
  return (
    <li className={box}>
      <div className="flex flex-wrap justify-between gap-2">
        <Link href={`/admin/users/${row.user_id}`} className="break-all font-semibold underline underline-offset-4">{row.display_name ?? "–"} · {row.email ?? "–"}</Link>
        <span>{t(`premium.plan.${row.plan_id}`)} · {rupiah(row.amount_minor, locale)}</span>
      </div>
      <p className="text-sm text-muted-foreground">#{row.id} · <LocalTime value={row.created_at} /> · {t(`premium.status.${row.status}`)}</p>
      <p className="whitespace-pre-wrap break-words text-sm">{row.payer_note}</p>
      {row.proof_url ? (
        <a href={row.proof_url} target="_blank" rel="noreferrer" className="justify-self-start">
          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
          <img src={row.proof_url} alt={t("pay.proofAlt")} className="max-h-48 rounded-xl border border-border" />
          <span className="text-sm underline underline-offset-4">{t("pay.enlarge")}</span>
        </a>
      ) : <p className="text-sm text-red-500">{t("pay.noProof")}</p>}
      {row.status === "pending" ? (
        <form onSubmit={decide} className="grid gap-3">
          <Field label={t("pay.adminNote")} name="note" maxLength={500} />
          <input type="hidden" name="id" value={row.id} />
          <div className="flex gap-2">
            <Button type="submit" name="decision" value="approve" disabled={pending}>{t("pay.approve")}</Button>
            <Button type="submit" name="decision" value="reject" variant="outline" disabled={pending}>{t("pay.reject")}</Button>
          </div>
          <FormMessage state={state} />
        </form>
      ) : row.review_note && <p className="text-sm">{t("pay.adminNote")}: {row.review_note}</p>}
    </li>
  );
}

export type PaymentAdmin = { capacity: Capacity[]; plans: Plan[]; qris: string | null; rows: PaymentRow[]; filter: (typeof paymentFilters)[number] };

export function PaymentPanel({ capacity, plans, qris, rows, filter }: PaymentAdmin) {
  const { t } = useI18n();
  return (
    <>
      <section className="grid gap-3">
        <h2 className="font-semibold">{t("pay.requests")}</h2>
        <p className="text-sm">{t("pay.checkFirst")}</p>
        <div className="flex flex-wrap gap-2">
          {paymentFilters.map((f) => <Link key={f} href={`/admin/premium?status=${f}`} className={buttonVariants({ variant: filter === f ? "default" : "outline" })}>{t(`premium.status.${f}`)}</Link>)}
        </div>
        {rows.length === 0 && <p className="text-muted-foreground">{t("premium.noTransactions")}</p>}
        <ul className="grid gap-3">{rows.map((r) => <Review key={r.id} row={r} />)}</ul>
      </section>
      <section className="grid gap-3">
        <h2 className="font-semibold">{t("pay.settings")}</h2>
        <QrisForm url={qris} />
        {plans.length === 0 && <p role="alert" className="text-sm text-red-500">{t("pay.plansUnavailable")}</p>}
        <div className="grid gap-3 sm:grid-cols-3">{plans.map((p) => <PlanForm key={p.id} plan={p} />)}</div>
      </section>
      <section className="grid gap-3">
        <h2 className="font-semibold">{t("capacity.title")}</h2>
        <p className="text-sm">{t("capacity.warning")}</p>
        <div className="grid gap-3 sm:grid-cols-3">{capacity.map((c) => <CapacityForm key={c.tier} policy={c} />)}</div>
      </section>
    </>
  );
}
