"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useI18n } from "@/lib/i18n/provider";
import type { FormState } from "@/lib/auth/actions";
import { submitPayment } from "@/lib/premium/actions";
import { rupiah } from "@/lib/premium/money";
import { proofTypes, validImage } from "@/lib/premium/schema";
import { createClient } from "@/lib/supabase/client";
import { FormMessage } from "@/components/auth/forms";
import type { Capacity, Entitlement, MyPremium, Plan, PremiumStatus, Transaction } from "@/lib/premium/types";
import { LocalTime } from "@/components/meetings/common";
import { SiteHeader } from "@/components/site-header";
import { Button, buttonVariants } from "@/components/ui/button";

const box = "rounded-2xl border border-border p-6";

export function PlanCards({ plans }: { plans: Plan[] }) {
  const { t, locale } = useI18n();
  return (
    <ul className="grid gap-4 sm:grid-cols-3">
      {plans.map((p) => (
        <li key={p.id} className={`${box} grid content-between gap-4`}>
          <div>
            <h2 className="text-xl font-semibold">{t(`premium.plan.${p.id}`)}</h2>
            <p className="mt-3 text-2xl font-bold">{p.price_minor === null ? t("pricing.tba") : rupiah(p.price_minor, locale)}</p>
          </div>
          {p.price_minor !== null && <Link href={`/premium/checkout?plan=${p.id}`} className={buttonVariants()}>{t("pay.pay")}</Link>}
        </li>
      ))}
    </ul>
  );
}

function CapacityNote({ capacity }: { capacity: Capacity[] }) {
  const { t } = useI18n();
  const of = (tier: Capacity["tier"]) => capacity.find((c) => c.tier === tier)?.max_participants;
  const free = of("free"), pro = of("premium"), ceiling = of("platform");
  if (!free || !pro || !ceiling) return null;
  return <p className="text-muted-foreground">{t("premium.benefits")}: {t("pricing.free")} {Math.min(free, ceiling)} · {t("pricing.pro")} {Math.min(pro, ceiling)}</p>;
}

export function PricingView({ plans, capacity }: { plans: Plan[]; capacity: Capacity[] }) {
  const { t } = useI18n();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto grid max-w-4xl gap-8 px-5 py-16">
        <div><h1 className="text-3xl font-bold tracking-tight">{t("pricing.title")}</h1><p className="mt-2 text-muted-foreground">{t("pricing.note")}</p></div>
        <PlanCards plans={plans} />
        <CapacityNote capacity={capacity} />
        <Link href="/premium" className="justify-self-start underline underline-offset-4">{t("premium.mine")}</Link>
      </main>
    </>
  );
}

export function PremiumBadge({ status }: { status: PremiumStatus }) {
  const { t } = useI18n();
  return (
    <p className="text-lg font-semibold">
      {t(status.active ? "premium.active" : "premium.inactive")}
      {status.lifetime && ` · ${t("premium.lifetime")}`}
      {status.active && status.until && !status.lifetime && <> · {t("premium.until")} <LocalTime value={status.until} /></>}
    </p>
  );
}

export function EntitlementList({ rows }: { rows: Entitlement[] }) {
  const { t } = useI18n();
  if (!rows.length) return <p className="text-muted-foreground">{t("premium.noHistory")}</p>;
  return (
    <ul className="grid gap-2 text-sm">
      {rows.map((e) => (
        <li key={e.id} className="rounded-xl border border-border p-3">
          <LocalTime value={e.starts_at} /> – {e.ends_at ? <LocalTime value={e.ends_at} /> : t("premium.lifetime")}
          {" · "}{t(`premium.source.${e.source}`)}
          {e.revoked_at && <span className="text-red-500"> · {t("premium.revoked")}</span>}
          {e.note && <span className="block text-muted-foreground">{e.note}{e.revoke_reason && ` / ${e.revoke_reason}`}</span>}
        </li>
      ))}
    </ul>
  );
}

function StatusTag({ status }: { status: Transaction["status"] }) {
  const { t } = useI18n();
  return <span className={`rounded-full border px-3 py-1 text-xs ${status === "rejected" || status === "failed" ? "border-red-500 text-red-500" : "border-border"}`}>{t(`premium.status.${status}`)}</span>;
}

function Transactions({ rows }: { rows: Transaction[] }) {
  const { t, locale } = useI18n();
  if (!rows.length) return <p className="text-muted-foreground">{t("premium.noTransactions")}</p>;
  return (
    <ul className="grid gap-2 text-sm">
      {rows.map((x) => (
        <li key={x.id} className="grid gap-1 rounded-xl border border-border p-3">
          <span className="flex flex-wrap items-center justify-between gap-2"><span><LocalTime value={x.created_at} /> · {rupiah(x.amount_minor, locale)}</span><StatusTag status={x.status} /></span>
          {x.payer_note && <span className="break-words text-muted-foreground">{x.payer_note}</span>}
          {x.review_note && <span className="break-words">{t("pay.adminNote")}: {x.review_note}</span>}
        </li>
      ))}
    </ul>
  );
}

export function PremiumView({ premium, plans, capacity }: { premium: MyPremium; plans: Plan[]; capacity: Capacity[] }) {
  const { t } = useI18n();
  const pending = premium.transactions.filter((x) => x.status === "pending");
  return (
    <div className="grid max-w-3xl gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("admin.premium")}</h1>
      <div className={box}><PremiumBadge status={premium} /><div className="mt-2"><CapacityNote capacity={capacity} /></div></div>
      {pending.length > 0 && <section className="grid gap-3"><h2 className="font-semibold">{t("premium.status.pending")}</h2><Transactions rows={pending} /></section>}
      {!premium.lifetime && pending.length === 0 && <PlanCards plans={plans} />}
      <Link href="/premium/history" className={`${buttonVariants({ variant: "outline" })} justify-self-start`}>{t("premium.history")}</Link>
    </div>
  );
}

function PaymentForm({ plan, amount, userId }: { plan: Plan; amount: number; userId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<FormState>({});
  const [pending, start] = useTransition();
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0] ?? null;
    const ok = chosen !== null && validImage(chosen);
    if (chosen && !ok) event.target.value = "";
    setFile(ok ? chosen : null);
    setPreview(ok ? URL.createObjectURL(chosen) : null);
    setState(chosen && !ok ? { message: "pay.badFile" } : {});
  }

  const ready = file !== null && note.trim().length >= 3;

  function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !ready) return;
    start(async () => {
      const path = `${userId}/${crypto.randomUUID()}.${proofTypes[file.type]}`;
      const upload = await createClient().storage.from("payment-proofs").upload(path, file, { contentType: file.type });
      if (upload.error) return setState({ message: "pay.uploadFailed" });
      const result = await submitPayment({ plan: plan.id, amount, proof: path, note });
      setState(result);
      if (result.ok) router.push("/premium");
    });
  }

  return (
    <form onSubmit={send} className="grid gap-4">
      <label className="grid gap-1.5 text-sm font-medium">{t("pay.proof")}
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={choose} required className="rounded-xl border border-border p-3 font-normal" />
      </label>
      {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file */}
      {preview && <img src={preview} alt={t("pay.preview")} className="max-h-80 justify-self-center rounded-xl border border-border" />}
      <label className="grid gap-1.5 text-sm font-medium">{t("pay.note")}
        <textarea value={note} onChange={(e) => setNote(e.target.value)} minLength={3} maxLength={500} rows={3} required
          placeholder={t("pay.noteHint")} className="rounded-xl border border-border bg-background p-3 font-normal" />
      </label>
      <FormMessage state={state} />
      <Button type="submit" size="lg" disabled={!ready || pending}>{t(pending ? "auth.wait" : "pay.send")}</Button>
    </form>
  );
}

export function CheckoutView({ plan, qris, premium, userId }: { plan: Plan | null; qris: string | null; premium: MyPremium; userId: string }) {
  const { t, locale } = useI18n();
  const blocker = premium.lifetime ? "premium.alreadyLifetime"
    : premium.transactions.some((x) => x.status === "pending") ? "pay.alreadyPending"
    : !plan || plan.price_minor === null || !qris ? "pay.closed" : null;
  return (
    <div className="grid max-w-md gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("pay.title")}</h1>
      {blocker && <p role="status" className="rounded-xl border border-border p-4">{t(blocker)}</p>}
      {!blocker && plan && plan.price_minor !== null && qris && (
        <>
          <div className={`${box} grid justify-items-center gap-3 text-center`}>
            <p className="font-semibold">{t(`premium.plan.${plan.id}`)}</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- QRIS uploaded by the Super Admin */}
            <img src={qris} alt="QRIS" className="w-full max-w-xs rounded-xl bg-white p-2" />
            <p className="text-sm text-muted-foreground">{t("pay.total")}</p>
            <p className="text-3xl font-bold">{rupiah(plan.price_minor, locale)}</p>
            <p className="text-sm">{t("pay.instructions")}</p>
          </div>
          <PaymentForm plan={plan} amount={plan.price_minor} userId={userId} />
        </>
      )}
      <Link href="/premium" className="underline underline-offset-4">{t("premium.mine")}</Link>
    </div>
  );
}

export function HistoryView({ premium }: { premium: MyPremium }) {
  const { t } = useI18n();
  return (
    <div className="grid max-w-2xl gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("premium.history")}</h1>
      <section className="grid gap-3"><h2 className="font-semibold">{t("premium.periods")}</h2><EntitlementList rows={premium.entitlements} /></section>
      <section className="grid gap-3"><h2 className="font-semibold">{t("premium.transactions")}</h2><Transactions rows={premium.transactions} /></section>
      <Link href="/premium" className="underline underline-offset-4">{t("premium.mine")}</Link>
    </div>
  );
}
