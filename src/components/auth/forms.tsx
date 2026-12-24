"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { forgotPassword, register, resetPassword, signIn, type FormState } from "@/lib/auth/actions";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/site-header";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/preferences";

const actions = { signIn, register, forgot: forgotPassword, reset: resetPassword };
export type Mode = keyof typeof actions;

export function Field({ label, ...props }: React.ComponentProps<"input"> & { label: string }) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      {label}
      <input className="h-11 rounded-xl border border-border bg-background px-3 font-normal focus:outline-2 focus:outline-foreground" {...props} />
    </label>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  const { t } = useI18n();
  if (!state.message) return null;
  return <p role={state.ok ? "status" : "alert"} className={`rounded-xl border p-3 text-sm ${state.ok ? "border-border" : "border-red-500 text-red-600 dark:text-red-400"}`}>{t(state.message)}</p>;
}

export function AuthForm({ mode, initial }: { mode: Mode; initial?: MessageKey }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(actions[mode], { message: initial });
  const link = (href: string, key: MessageKey) => <Link href={href} className="underline underline-offset-4">{t(key)}</Link>;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex items-center justify-between"><Logo /><ThemeSwitcher /></div>
      <h1 className="text-3xl font-bold tracking-tight">{t(`auth.title.${mode}`)}</h1>
      <form method="post" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }} className="grid gap-4">
        {mode === "register" && <Field label={t("auth.name")} name="displayName" autoComplete="name" maxLength={60} required />}
        {mode !== "reset" && <Field label={t("auth.email")} name="email" type="email" autoComplete="email" required />}
        {mode !== "forgot" && (
          <Field label={t(mode === "reset" ? "auth.newPassword" : "auth.password")} name="password" type="password"
            autoComplete={mode === "signIn" ? "current-password" : "new-password"} minLength={mode === "signIn" ? 1 : 8} maxLength={72} required />
        )}
        {(mode === "register" || mode === "reset") && <p className="text-xs text-muted-foreground">{t("auth.passwordHint")}</p>}
        <FormMessage state={state} />
        <Button type="submit" size="lg" disabled={pending}>{t(pending ? "auth.wait" : `auth.submit.${mode}`)}</Button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        {mode === "signIn" && <>{link("/forgot-password", "auth.title.forgot")}{link("/register", "nav.register")}</>}
        {(mode === "register" || mode === "forgot") && link("/sign-in", "nav.signIn")}
        {mode === "reset" && link("/app", "nav.app")}
        <LanguageSwitcher />
      </div>
    </main>
  );
}
