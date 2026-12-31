"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getEnv } from "@/lib/env";
import type { MessageKey } from "@/lib/i18n/en";
import { createClient } from "@/lib/supabase/server";
import { captchaToken, GOOGLE_SIGN_IN, mailProblem, returnOrigin } from "./security";
import { displayName, email, password, registerSchema, safeNext, signInSchema } from "./schemas";

export type FormState = { message?: MessageKey; ok?: boolean };

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const input = signInSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await createClient();
  if (!supabase) return { message: "auth.notConfigured" };
  const { error } = await supabase.auth.signInWithPassword({ ...input.data, options: { captchaToken: captchaToken(form) } });
  if (error) return { message: error.code === "captcha_failed" ? "auth.captcha" : error.code === "email_not_confirmed" ? "auth.unconfirmed" : error.code === "user_banned" ? "auth.suspended" : error.status === 429 ? "auth.rateLimited" : "auth.badCredentials" };
  // A restricted account goes straight to the status page.
  if ((await supabase.rpc("my_account_blocked")).data === true) redirect("/suspended");
  redirect(safeNext(String(form.get("next") ?? "")));
}

export async function register(_: FormState, form: FormData): Promise<FormState> {
  const input = registerSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await createClient();
  if (!supabase) return { message: "auth.notConfigured" };
  const { data, error } = await supabase.auth.signUp({
    email: input.data.email,
    password: input.data.password,
    options: { captchaToken: captchaToken(form), data: { display_name: input.data.displayName }, emailRedirectTo: `${getEnv()!.siteUrl}/auth/confirm?next=${safeNext(String(form.get("next") ?? ""))}` },
  });
  if (error) {
    if (error.code === "captcha_failed") return { message: "auth.captcha" };
    const mail = mailProblem(error);
    if (mail) return { message: mail };
    console.error("Sign-up failed", error.code, error.status);
    return { message: error.status === 429 ? "auth.rateLimited" : "auth.failed" };
  }
  if (data.session) redirect(safeNext(String(form.get("next") ?? "")));
  return { message: "auth.checkEmail", ok: true };
}

/** Sends the browser to Google. Supabase checks Google's answer and links accounts by verified e-mail. */
export async function signInWithGoogle(next: string): Promise<FormState> {
  if (!GOOGLE_SIGN_IN) return { message: "auth.notConfigured" };
  const supabase = await createClient();
  if (!supabase) return { message: "auth.notConfigured" };
  // Back to the same address the person is on: the sign-in cookie belongs to that address only.
  const base = returnOrigin((await headers()).get("origin"), getEnv()!.siteUrl);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${base}/auth/confirm?next=${safeNext(next)}`, queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) return { message: "auth.failed" };
  redirect(data.url);
}

export async function forgotPassword(_: FormState, form: FormData): Promise<FormState> {
  const input = email.safeParse(form.get("email"));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await createClient();
  if (!supabase) return { message: "auth.notConfigured" };
  const { error } = await supabase.auth.resetPasswordForEmail(input.data, {
    redirectTo: `${getEnv()!.siteUrl}/auth/confirm?next=/reset-password`,
    captchaToken: captchaToken(form),
  });
  if (error?.code === "captcha_failed") return { message: "auth.captcha" };
  const mail = error ? mailProblem(error) : null;
  if (mail) return { message: mail };
  if (error?.status === 429) return { message: "auth.rateLimited" };
  // Same answer whether or not the address has an account.
  return { message: "auth.resetSent", ok: true };
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const input = password.safeParse(form.get("password"));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await createClient();
  if (!supabase) return { message: "auth.notConfigured" };
  // Accounts with an authenticator must pass it before the password can change.
  if (form.has("factorId")) {
    const factorId = String(form.get("factorId"));
    const code = String(form.get("code") ?? "");
    if (!/^\d{6}$/.test(code) || (await supabase.auth.mfa.challengeAndVerify({ factorId, code })).error) return { message: "admin.badCode" };
  }
  const { error } = await supabase.auth.updateUser({ password: input.data });
  if (error) return { message: error.code === "same_password" ? "auth.samePassword" : "auth.failed" };
  return { message: "auth.passwordSaved", ok: true };
}

export async function updateName(_: FormState, form: FormData): Promise<FormState> {
  const input = displayName.safeParse(form.get("displayName"));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await createClient();
  if (!supabase) return { message: "auth.notConfigured" };
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/sign-in");
  const { error } = await supabase.from("profiles").update({ display_name: input.data }).eq("id", data.claims.sub);
  if (error) return { message: "auth.failed" };
  revalidatePath("/app", "layout");
  return { message: "account.saved", ok: true };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase?.auth.signOut();
  redirect("/");
}
