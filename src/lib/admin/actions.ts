"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { origin } from "./request";
import { signInSchema } from "@/lib/auth/schemas";
import { captchaToken } from "@/lib/auth/security";
import type { MessageKey } from "@/lib/i18n/en";
import { createServiceClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type AdminState = { message?: MessageKey; enroll?: { factorId: string; qr: string; secret: string } };

async function log(actor: string | null, action: string, target: string, ok: boolean) {
  const { ip, request } = await origin();
  const { error } = (await createServiceClient()?.rpc("record_admin_event", {
    p_actor: actor, p_action: action, p_target: target, p_result: ok ? "success" : "failure", p_ip: ip, p_request: request,
  })) ?? { error: new Error("not configured") };
  if (error) console.error("Audit write failed", action, error.message);
  return !error;
}

async function allowed(email: string) {
  const { ip } = await origin();
  const result = await createServiceClient()?.rpc("admin_login_allowed", { p_email: email, p_ip: ip });
  return result && !result.error ? Boolean(result.data) : null;
}

export async function adminSignIn(_: AdminState, form: FormData): Promise<AdminState> {
  const input = signInSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await createClient();
  const open = await allowed(input.data.email);
  if (!supabase || open === null) return { message: "admin.notConfigured" };
  if (!open) return { message: "auth.rateLimited" };
  const { data, error } = await supabase.auth.signInWithPassword({ ...input.data, options: { captchaToken: captchaToken(form) } });
  // A failed anti-bot check says nothing about the password, so it is not logged as a bad login.
  if (error?.code === "captcha_failed") return { message: "auth.captcha" };
  const role = error ? null : (await supabase.rpc("my_admin_role")).data;
  if (role !== "admin" && role !== "super_admin") {
    if (!error) await supabase.auth.signOut({ scope: "local" });
    await log(data.user?.id ?? null, "admin_login_failed", input.data.email, false);
    return { message: "admin.badLogin" };
  }
  redirect("/admin/login");
}

async function pendingAdmin() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user?.email) redirect("/admin/login");
  const { data: role } = await supabase.rpc("my_admin_role");
  if (role !== "admin" && role !== "super_admin") redirect("/admin/login");
  return { supabase, user, email: user.email };
}

export async function startEnrollment(): Promise<AdminState> {
  const { supabase } = await pendingAdmin();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  // A verified factor must be used, never replaced from here.
  if (factors?.all.some((f) => f.status === "verified")) redirect("/admin/login");
  for (const f of factors?.all ?? []) await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "AZLA Admin" });
  if (error) return { message: "auth.failed" };
  return { enroll: { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret } };
}

const codeSchema = z.object({ factorId: z.uuid(), code: z.string().regex(/^\d{6}$/) });

export async function verifyCode(previous: AdminState, form: FormData): Promise<AdminState> {
  const input = codeSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { ...previous, message: "admin.badCode" };
  const { supabase, user, email } = await pendingAdmin();
  if (!(await allowed(email))) return { ...previous, message: "auth.rateLimited" };
  const enrolling = previous.enroll !== undefined;
  const { error } = await supabase.auth.mfa.challengeAndVerify(input.data);
  if (error) {
    await log(user.id, "admin_mfa_failed", email, false);
    return { ...previous, message: "admin.badCode" };
  }
  if (enrolling) await log(user.id, "admin_mfa_enrolled", email, true);
  // No audit record, no admin session.
  if (!(await log(user.id, "admin_login", email, true))) {
    await supabase.auth.signOut({ scope: "local" });
    return { message: "admin.notConfigured" };
  }
  redirect("/admin/dashboard");
}

export async function adminSignOut() {
  const supabase = await createClient();
  await supabase?.auth.signOut({ scope: "local" });
  redirect("/admin/login");
}
