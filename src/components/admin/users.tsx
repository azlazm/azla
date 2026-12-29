"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { grantPremium, revokePremium } from "@/lib/admin/premium";
import { deleteAccount, setAccount, setRole } from "@/lib/admin/users";
import { accountStates, assignableRoles, type AccountState, type UserDetail, type UserRow } from "@/lib/admin/types";
import type { FormState } from "@/lib/auth/actions";
import { useI18n } from "@/lib/i18n/provider";
import type { PremiumRow, PremiumStatus } from "@/lib/premium/types";
import { EntitlementList, PremiumBadge } from "@/components/premium";
import { Field, FormMessage } from "@/components/auth/forms";
import { LocalTime } from "@/components/meetings/common";
import { Button, buttonVariants } from "@/components/ui/button";
import { PaymentPanel, type PaymentAdmin } from "./payments";
import { AdminShell } from "./shell";

const control = "h-11 rounded-xl border border-border bg-background px-3";
const box = "grid gap-3 rounded-2xl border border-border p-4";

export function UsersView({ rows, total, search, state, page }: { rows: UserRow[]; total: number; search: string; state: AccountState | null; page: number }) {
  const { t } = useI18n();
  const to = (p: number) => `/admin/users?${new URLSearchParams({ q: search, state: state ?? "", page: String(p) })}`;
  return (
    <AdminShell current="users">
      <form action="/admin/users" className="flex flex-wrap gap-2">
        <input name="q" defaultValue={search} maxLength={100} placeholder={t("users.search")} aria-label={t("users.search")} className={`${control} min-w-0 flex-1`} />
        <select name="state" defaultValue={state ?? ""} aria-label={t("users.state")} className={control}>
          <option value="">{t("admin.all")}</option>
          {accountStates.map((s) => <option key={s} value={s}>{t(`state.${s}`)}</option>)}
        </select>
        <Button type="submit">{t("users.find")}</Button>
      </form>
      <p className="text-sm text-muted-foreground">{t("users.total")}: {total}</p>
      <ul className="grid gap-2">
        {rows.map((u) => (
          <li key={u.id}>
            <Link href={`/admin/users/${u.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border p-4 hover:bg-muted">
              <span className="min-w-0"><span className="block font-semibold">{u.display_name}</span><span className="block break-all text-sm text-muted-foreground">{u.email}</span></span>
              <span className="flex flex-wrap gap-2 text-xs">
                {u.flagged && <span className="rounded-full border border-red-500 px-3 py-1 text-red-500">{t("users.flagged")}</span>}
                <span className="rounded-full border border-border px-3 py-1">{t(`role.${u.role}` as "role.user")}</span>
                <span className="rounded-full border border-border px-3 py-1">{t(`state.${u.state}`)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        {page > 1 && <Link href={to(page - 1)} className={buttonVariants({ variant: "outline" })}>{t("users.previous")}</Link>}
        {page * 20 < total && <Link href={to(page + 1)} className={buttonVariants({ variant: "outline" })}>{t("users.next")}</Link>}
      </div>
    </AdminShell>
  );
}

function useConfirmedAction(action: (state: FormState, form: FormData) => Promise<FormState>) {
  const { t } = useI18n();
  const [state, run, pending] = useActionState(action, {});
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    if (window.confirm(t("users.confirm"))) startTransition(() => run(data));
  };
  return { state, pending, onSubmit };
}

function PremiumSection({ userId, premium, superAdmin }: { userId: string; premium: PremiumStatus; superAdmin: boolean }) {
  const { t } = useI18n();
  const grant = useConfirmedAction(grantPremium);
  const revoke = useConfirmedAction(revokePremium);
  const [period, setPeriod] = useState("30");
  return (
    <section className={box}>
      <h2 className="font-semibold">{t("admin.premium")}</h2>
      <PremiumBadge status={premium} />
      {superAdmin && !premium.lifetime && (
        <form onSubmit={grant.onSubmit} className="grid gap-3">
          <input type="hidden" name="user" value={userId} />
          <label className="grid gap-1.5 text-sm font-medium">{t("premium.period")}
            <select name="period" value={period} onChange={(e) => setPeriod(e.target.value)} className={control}>
              <option value="30">{t("users.day30")}</option><option value="365">{t("premium.year")}</option>
              <option value="custom">{t("premium.custom")}</option><option value="lifetime">{t("premium.lifetime")}</option>
            </select>
          </label>
          {period === "custom" ? <Field label={t("premium.endDate")} name="until" type="date" required /> : <input type="hidden" name="until" value="" />}
          <Field label={t("premium.note")} name="note" minLength={3} maxLength={500} required />
          <Button type="submit" disabled={grant.pending}>{t(premium.active ? "premium.extend" : "premium.grant")}</Button>
          <FormMessage state={grant.state} />
        </form>
      )}
      {superAdmin && premium.active && (
        <form onSubmit={revoke.onSubmit} className="grid gap-3">
          <input type="hidden" name="user" value={userId} />
          <Field label={t("users.reason")} name="note" minLength={3} maxLength={500} required />
          <Button type="submit" variant="outline" disabled={revoke.pending}>{t("premium.revoke")}</Button>
          <FormMessage state={revoke.state} />
        </form>
      )}
      <EntitlementList rows={premium.entitlements} />
    </section>
  );
}

export function PremiumAccounts({ rows, payments }: { rows: PremiumRow[]; payments: PaymentAdmin | null }) {
  const { t } = useI18n();
  return (
    <AdminShell current="premium">
      {payments && <PaymentPanel {...payments} />}
      <h2 className="font-semibold">{t("admin.stat.premium")}</h2>
      <p className="text-sm text-muted-foreground">{t("premium.manageHint")}</p>
      {rows.length === 0 && <p className="text-muted-foreground">{t("premium.none")}</p>}
      <ul className="grid gap-2">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/admin/users/${r.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border p-4 hover:bg-muted">
              <span className="break-all">{r.display_name} · {r.email}</span>
              <span className="text-sm">{r.lifetime ? t("premium.lifetime") : r.until && <LocalTime value={r.until} />}</span>
            </Link>
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}

export function UserView({ user, self, superAdmin, premium }: { user: UserDetail; self: boolean; superAdmin: boolean; premium: PremiumStatus | null }) {
  const { t } = useI18n();
  const account = useConfirmedAction(setAccount);
  const role = useConfirmedAction(setRole);
  const remove = useConfirmedAction(deleteAccount);
  const privileged = user.role === "admin" || user.role === "super_admin";
  const facts: [string, React.ReactNode][] = [
    [t("auth.email"), user.email],
    [t("users.state"), t(`state.${user.state}`)],
    [t("users.role"), t(`role.${user.role}` as "role.user")],
    [t("users.verified"), t(user.confirmed ? "users.yes" : "users.no")],
    [t("users.created"), <LocalTime key="c" value={user.created_at} />],
    [t("users.lastSignIn"), user.last_sign_in_at ? <LocalTime key="l" value={user.last_sign_in_at} /> : "–"],
    [t("users.hosted"), user.hosted],
    [t("users.joined"), user.joined],
    [t("users.meetings24h"), user.meetings_24h],
    [t("users.joinFailures"), user.join_failures_24h],
  ];
  if (user.reason && user.state !== "active") facts.push([t("users.reason"), user.reason]);
  if (user.until && user.state === "suspended") facts.push([t("users.until"), <LocalTime key="u" value={user.until} />]);
  return (
    <AdminShell current="users">
      <div><Link href="/admin/users" className="text-sm underline underline-offset-4">{t("users.back")}</Link><h1 className="mt-2 text-2xl font-bold">{user.display_name}</h1></div>
      <dl className={`${box} sm:grid-cols-2`}>
        {facts.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-all">{value}</dd></div>)}
      </dl>

      {self && <p className="text-sm text-muted-foreground">{t("users.self")}</p>}
      {!self && privileged && <p className="text-sm text-muted-foreground">{t("users.demoteFirst")}</p>}

      {!self && !privileged && (
        <form onSubmit={account.onSubmit} className={box}>
          <h2 className="font-semibold">{t("users.changeState")}</h2>
          <input type="hidden" name="user" value={user.id} />
          <Field label={t("users.reason")} name="reason" minLength={3} maxLength={500} required />
          <p className="-mt-2 text-xs text-muted-foreground">{t("acct.reasonVisible")}</p>
          <label className="grid gap-1.5 text-sm font-medium">{t("users.duration")}
            <select name="days" defaultValue="7" className={control}>
              <option value="1">{t("users.day1")}</option><option value="7">{t("users.day7")}</option>
              <option value="30">{t("users.day30")}</option><option value="0">{t("users.forever")}</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            {accountStates.filter((s) => s !== user.state).map((s) => (
              <Button key={s} type="submit" name="state" value={s} disabled={account.pending} variant="outline">{t(`do.${s}`)}</Button>
            ))}
          </div>
          <FormMessage state={account.state} />
        </form>
      )}

      {!self && superAdmin && (
        <form onSubmit={role.onSubmit} className={box}>
          <h2 className="font-semibold">{t("users.changeRole")}</h2>
          <p className="text-sm text-muted-foreground">{t("users.moderatorNote")}</p>
          <input type="hidden" name="user" value={user.id} />
          <select name="role" defaultValue={user.role} aria-label={t("users.role")} className={control}>
            {assignableRoles.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
          </select>
          <Field label={t("users.reason")} name="reason" minLength={3} maxLength={500} required />
          <Button type="submit" disabled={role.pending}>{t("users.saveRole")}</Button>
          <FormMessage state={role.state} />
        </form>
      )}

      {!self && superAdmin && user.role === "user" && user.state === "deleted" && (
        <form onSubmit={remove.onSubmit} className={`${box} border-red-500`}>
          <h2 className="font-semibold text-red-500">{t("users.deleteForever")}</h2>
          <p className="text-sm">{t("users.deleteWarning")}</p>
          <input type="hidden" name="user" value={user.id} />
          <Field label={t("users.typeEmail")} name="email" autoComplete="off" required />
          <Button type="submit" disabled={remove.pending}>{t("users.deleteForever")}</Button>
          <FormMessage state={remove.state} />
        </form>
      )}

      {premium && <PremiumSection userId={user.id} premium={premium} superAdmin={superAdmin} />}

      {user.history.length > 0 && (
        <section className={box}>
          <h2 className="font-semibold">{t("users.history")}</h2>
          <ul className="grid gap-2 text-sm">
            {user.history.map((h) => <li key={h.id}><LocalTime value={h.at} /> · {t(`state.${h.state}`)} · {h.reason}</li>)}
          </ul>
        </section>
      )}
    </AdminShell>
  );
}
