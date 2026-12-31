"use client";

import Link from "next/link";
import { startTransition, useActionState, useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { forgotPassword, register, resetPassword, signIn, signInWithGoogle, type FormState } from "@/lib/auth/actions";
import { GOOGLE_SIGN_IN } from "@/lib/auth/security";
import { Turnstile } from "./turnstile";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/site-header";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/preferences";

const actions = { signIn, register, forgot: forgotPassword, reset: resetPassword };
export type Mode = keyof typeof actions;

export function Field({ label, type, ...props }: React.ComponentProps<"input"> & { label: string }) {
  const { t } = useI18n();
  const id = useId();
  const [visible, setVisible] = useState(false);
  const secret = type === "password";
  const toggle = t(visible ? "auth.hidePassword" : "auth.showPassword");
  return (
    <div className="grid gap-1.5 text-sm font-medium">
      <label htmlFor={id}>{label}</label>
      <div className="relative grid">
        <input id={id} type={secret && visible ? "text" : type}
          className={`h-11 min-w-0 rounded-xl border border-border bg-background px-3 font-normal focus:outline-2 focus:outline-foreground ${secret ? "pe-12" : ""}`} {...props} />
        {secret && (
          <button type="button" onClick={() => setVisible(!visible)} aria-label={toggle} title={toggle} aria-controls={id} aria-pressed={visible}
            className="absolute inset-y-0 end-0 grid w-11 place-items-center rounded-e-xl text-muted-foreground hover:text-foreground">
            {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        )}
      </div>
    </div>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  const { t } = useI18n();
  if (!state.message) return null;
  return <p role={state.ok ? "status" : "alert"} className={`rounded-xl border p-3 text-sm ${state.ok ? "border-border" : "border-red-500 text-red-600 dark:text-red-400"}`}>{t(state.message)}</p>;
}

export function AuthForm({ mode, initial, next, factorId }: { mode: Mode; initial?: MessageKey; next?: string; factorId?: string }) {
  const query = next ? `?next=${next}` : "";
  const { t } = useI18n();
  const [state, action, pending] = useActionState(actions[mode], { message: initial });
  const link = (href: string, key: MessageKey) => <Link href={href} className="underline underline-offset-4">{t(key)}</Link>;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex items-center justify-between"><Logo /><ThemeSwitcher /></div>
      <h1 className="text-3xl font-bold tracking-tight">{t(`auth.title.${mode}`)}</h1>
      <form method="post" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }} className="grid gap-4">
        {next && <input type="hidden" name="next" value={next} />}
        {mode === "register" && <Field label={t("auth.name")} name="displayName" autoComplete="name" maxLength={60} required />}
        {mode !== "reset" && <Field label={t("auth.email")} name="email" type="email" autoComplete="email" required />}
        {mode !== "forgot" && (
          <Field label={t(mode === "reset" ? "auth.newPassword" : "auth.password")} name="password" type="password"
            autoComplete={mode === "signIn" ? "current-password" : "new-password"} minLength={mode === "signIn" ? 1 : 8} maxLength={72} required />
        )}
        {(mode === "register" || mode === "reset") && <p className="text-xs text-muted-foreground">{t("auth.passwordHint")}</p>}
        {factorId && (
          <>
            <input type="hidden" name="factorId" value={factorId} />
            <Field label={t("admin.code")} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required />
          </>
        )}
        {mode !== "reset" && <Turnstile round={state} />}
        <FormMessage state={state} />
        <Button type="submit" size="lg" disabled={pending}>{t(pending ? "auth.wait" : `auth.submit.${mode}`)}</Button>
      </form>
      {GOOGLE_SIGN_IN && (mode === "signIn" || mode === "register") && <Google next={next ?? "/app"} />}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        {mode === "signIn" && <>{link("/forgot-password", "auth.title.forgot")}{link(`/register${query}`, "nav.register")}</>}
        {(mode === "register" || mode === "forgot") && link(`/sign-in${query}`, "nav.signIn")}
        {mode === "reset" && link("/app", "nav.app")}
        <LanguageSwitcher />
      </div>
    </main>
  );
}

function Google({ next }: { next: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<FormState>({});
  const [pending, setPending] = useState(false);
  // On success the server sends the browser to Google, so only a failure comes back.
  const start = async () => {
    setPending(true);
    setState((await signInWithGoogle(next)) ?? {});
    setPending(false);
  };
  return (
    <div className="grid gap-3">
      <Button type="button" variant="outline" size="lg" disabled={pending} onClick={() => startTransition(start)}>
        {t(pending ? "auth.wait" : "auth.google")}
      </Button>
      <FormMessage state={state} />
    </div>
  );
}
