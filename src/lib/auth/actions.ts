"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getEnv } from "@/lib/env";
import type { MessageKey } from "@/lib/i18n/en";
import { createClient } from "@/lib/supabase/server";
import { displayName, email, password, registerSchema, signInSchema } from "./schemas";

export type FormState = { message?: MessageKey; ok?: boolean };

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const input = signInSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await createClient();
  if (!supabase) return { message: "auth.notConfigured" };
  const { error } = await supabase.auth.signInWithPassword(input.data);
  if (error) return { message: error.status === 429 ? "auth.rateLimited" : "auth.badCredentials" };
  redirect("/app");
}

export async function register(_: FormState, form: FormData): Promise<FormState> {
  const input = registerSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await createClient();
  if (!supabase) return { message: "auth.notConfigured" };
  const { data, error } = await supabase.auth.signUp({
    email: input.data.email,
    password: input.data.password,
    options: { data: { display_name: input.data.displayName }, emailRedirectTo: `${getEnv()!.siteUrl}/auth/confirm` },
  });
  if (error) return { message: error.status === 429 ? "auth.rateLimited" : "auth.failed" };
  if (data.session) redirect("/app");
  return { message: "auth.checkEmail", ok: true };
}

export async function forgotPassword(_: FormState, form: FormData): Promise<FormState> {
  const input = email.safeParse(form.get("email"));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await createClient();
  if (!supabase) return { message: "auth.notConfigured" };
  const { error } = await supabase.auth.resetPasswordForEmail(input.data, {
    redirectTo: `${getEnv()!.siteUrl}/auth/confirm?next=/reset-password`,
  });
  if (error?.status === 429) return { message: "auth.rateLimited" };
  // Same answer whether or not the address has an account.
  return { message: "auth.resetSent", ok: true };
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const input = password.safeParse(form.get("password"));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await createClient();
  if (!supabase) return { message: "auth.notConfigured" };
  const { error } = await supabase.auth.updateUser({ password: input.data });
  if (error) return { message: "auth.failed" };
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
