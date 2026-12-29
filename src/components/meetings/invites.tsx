"use client";

import Link from "next/link";
import { startTransition, useActionState, useTransition } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { acceptInvite, createInvite, inviteUser, revokeInvite, setAccess } from "@/lib/meetings/invites";
import { expiryHours, useLimits } from "@/lib/meetings/invite-schema";
import { Field, FormMessage } from "@/components/auth/forms";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/preferences";
import { Logo } from "@/components/site-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton, LocalTime } from "./common";

const box = "grid gap-3 rounded-2xl border border-border p-4";
const control = "h-11 rounded-xl border border-border bg-background px-3";

export type Invite = {
  id: string; code: string; label: string | null; max_uses: number | null; uses: number; expires_at: string | null;
  needs_approval: boolean; revoked_at: string | null; people: string[];
};
type Props = { meeting: string; code: string; title: string; siteUrl: string; invites: Invite[]; inviteOnly: boolean; max: number | null; capacity: number };

/** Submits without letting React clear the form on failure. */
const submit = (action: (data: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  startTransition(() => action(data));
};

export function InvitesView({ meeting, code, title, siteUrl, invites, inviteOnly, max, capacity }: Props) {
  const { t } = useI18n();
  const [created, create, creating] = useActionState(createInvite, {});
  const [saved, save, saving] = useActionState(setAccess, {});
  const [sent, send, sending] = useActionState(inviteUser, {});
  const [revoking, start] = useTransition();
  const select = (name: string, label: string, options: readonly number[], text: (n: number) => string, none: string) => (
    <label className="grid gap-1.5 text-sm font-medium">{label}
      <select name={name} defaultValue="" className={control}>
        <option value="">{none}</option>
        {options.map((n) => <option key={n} value={n}>{text(n)}</option>)}
      </select>
    </label>
  );
  return (
    <main className="mx-auto grid max-w-3xl gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3"><Logo /><div className="flex gap-2"><LanguageSwitcher /><ThemeSwitcher /></div></header>
      <div>
        <Link href={`/m/${code}`} className="text-sm underline underline-offset-4">{t("invite.back")}</Link>
        <h1 className="mt-2 text-2xl font-bold">{t("invite.title")} · {title}</h1>
      </div>

      <form onSubmit={submit(save)} className={box}>
        <h2 className="font-semibold">{t("invite.access")}</h2>
        <input type="hidden" name="meeting" value={meeting} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="inviteOnly" defaultChecked={inviteOnly} />{t("invite.only")}</label>
        <Field label={t("invite.maxPeople")} name="max" inputMode="numeric" pattern="\d*" maxLength={4} defaultValue={max ?? ""} />
        <p className="text-sm text-muted-foreground">{t("invite.effective")}: {capacity}</p>
        <Button type="submit" disabled={saving}>{t("account.save")}</Button>
        <FormMessage state={saved} />
      </form>

      <form onSubmit={submit(send)} className={box}>
        <h2 className="font-semibold">{t("invite.byEmail")}</h2>
        <p className="text-sm text-muted-foreground">{t("invite.byEmailHint")}</p>
        <input type="hidden" name="meeting" value={meeting} />
        <Field label={t("auth.email")} name="email" type="email" maxLength={254} required />
        <Button type="submit" disabled={sending}>{t("invite.send")}</Button>
        <FormMessage state={sent} />
      </form>

      <form onSubmit={submit(create)} className={box}>
        <h2 className="font-semibold">{t("invite.new")}</h2>
        <p className="text-sm text-muted-foreground">{t("invite.hint")}</p>
        <input type="hidden" name="meeting" value={meeting} />
        <Field label={t("invite.label")} name="label" maxLength={60} />
        {select("maxUses", t("invite.maxUses"), useLimits, String, t("invite.unlimited"))}
        {select("hours", t("invite.expiry"), expiryHours, (h) => t(`invite.hours${h}` as "invite.hours1"), t("invite.never"))}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="approval" />{t("invite.approval")}</label>
        <Button type="submit" disabled={creating}>{t("invite.create")}</Button>
        <FormMessage state={created} />
      </form>

      <ul className="grid gap-3">
        {invites.map((i) => (
          <li key={i.id} className={box}>
            <p className="font-semibold">{i.label ?? i.code.slice(0, 8)}</p>
            <p className="text-sm text-muted-foreground">
              {t("invite.used")}: {i.uses} / {i.max_uses ?? t("invite.unlimited")} · {t("invite.expiry")}: {i.expires_at ? <LocalTime value={i.expires_at} /> : t("invite.never")}
              {i.needs_approval && ` · ${t("invite.approval")}`}
            </p>
            {i.people.length > 0 && <p className="break-words text-sm">{i.people.join(", ")}</p>}
            {i.revoked_at ? <p className="text-sm text-red-500">{t("invite.revoked")}</p> : (
              <div className="flex flex-wrap gap-2">
                <CopyButton text={`${title}\n${siteUrl}/i/${i.code}`} label={t("meeting.copyLink")} />
                <Button type="button" variant="outline" disabled={revoking}
                  onClick={() => window.confirm(t("invite.revokeConfirm")) && start(async () => { await revokeInvite(i.id); })}>{t("invite.revoke")}</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}

export function AcceptView({ code, preview }: { code: string; preview: { title: string; host: string } | null }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(acceptInvite, {});
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex items-center justify-between"><Logo /><ThemeSwitcher /></div>
      {preview ? (
        <form onSubmit={submit(action)} className="grid gap-4">
          <h1 className="text-3xl font-bold tracking-tight">{preview.title}</h1>
          <p className="text-muted-foreground">{t("meeting.hostedBy")} {preview.host}</p>
          <input type="hidden" name="code" value={code} />
          <FormMessage state={state} />
          <Button type="submit" size="lg" disabled={pending}>{t(pending ? "auth.wait" : "hero.join")}</Button>
        </form>
      ) : <p role="alert">{t("invite.invalid")}</p>}
      <Link href="/app" className={buttonVariants({ variant: "ghost" })}>{t("nav.app")}</Link>
      <LanguageSwitcher />
    </main>
  );
}
