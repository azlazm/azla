"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/auth/actions";
import type { MessageKey } from "@/lib/i18n/en";
import { closeRoom, disconnectUser } from "@/lib/livekit";
import { createServiceClient } from "@/lib/supabase/admin";
import { requireAdmin } from "./guard";
import { origin } from "./request";
import { accountStates, assignableRoles } from "./types";

// Every permission rule is checked again inside the database functions.
const reason = z.string().trim().min(3).max(500);

function problem(message: string): MessageKey {
  if (message.includes("reason_required")) return "users.reasonRequired";
  if (message.includes("email_mismatch")) return "users.emailMismatch";
  if (message.includes("soft_delete_first")) return "users.softFirst";
  if (message.includes("not_active") || message.includes("not_confirmed")) return "users.roleNeedsActive";
  if (message.includes("permission") || message.includes("privilege")) return "users.notAllowed";
  return "auth.failed";
}

const accountSchema = z.object({ user: z.uuid(), state: z.enum(accountStates), reason, days: z.coerce.number().pipe(z.union([z.literal(0), z.literal(1), z.literal(7), z.literal(30)])) });

export async function setAccount(_: FormState, form: FormData): Promise<FormState> {
  const input = accountSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "users.reasonRequired" };
  const v = input.data;
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const until = v.state === "suspended" && v.days ? new Date(Date.now() + v.days * 86_400_000) : null;
  const { data, error } = await supabase.rpc("admin_set_account", {
    p_user: v.user, p_state: v.state, p_reason: v.reason, p_until: until?.toISOString() ?? null, p_ip: ip, p_request: request,
  });
  if (error) return { message: problem(error.message) };
  const result = data as { blocked: boolean; ended: string[]; sessions_revoked: boolean };

  // Suspended and banned people may still sign in, but only to the status page. A closed account may not.
  const ban = v.state === "deleted" ? "876000h" : "none";
  const service = createServiceClient();
  const banned = service ? !(await service.auth.admin.updateUserById(v.user, { ban_duration: ban })).error : false;
  let cleared = true;
  if (result.blocked) {
    const done = await Promise.all([disconnectUser(v.user), ...result.ended.map((id) => closeRoom(id))]);
    cleared = done.every(Boolean) && result.sessions_revoked;
  }
  revalidatePath("/admin", "layout");
  return banned && cleared ? { message: "account.saved", ok: true } : { message: "users.partial" };
}

const roleSchema = z.object({ user: z.uuid(), role: z.enum(assignableRoles), reason });

export async function setRole(_: FormState, form: FormData): Promise<FormState> {
  const input = roleSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "users.reasonRequired" };
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const v = input.data;
  const { error } = await supabase.rpc("admin_set_role", { p_user: v.user, p_role: v.role, p_reason: v.reason, p_ip: ip, p_request: request });
  if (error) return { message: problem(error.message) };
  revalidatePath("/admin", "layout");
  return { message: "account.saved", ok: true };
}

export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({ user: z.uuid(), email: z.string().trim().max(254) }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "users.emailMismatch" };
  const { supabase, userId } = await requireAdmin();
  const check = await supabase.rpc("admin_check_delete", { p_user: input.data.user, p_email: input.data.email });
  if (check.error) return { message: problem(check.error.message) };
  const service = createServiceClient();
  if (!service) return { message: "admin.notConfigured" };
  const { ip, request } = await origin();
  const record = (ok: boolean) => service.rpc("record_admin_event", {
    p_actor: userId, p_action: "account_deleted", p_target: check.data, p_result: ok ? "success" : "failure", p_ip: ip, p_request: request,
  });
  // Supabase refuses to delete an account that still owns stored files.
  for (const name of ["avatars", "payment-proofs", "appeal-attachments"]) {
    const bucket = service.storage.from(name);
    const files = (await bucket.list(input.data.user)).data ?? [];
    if (files.length) await bucket.remove(files.map((f) => `${input.data.user}/${f.name}`));
  }
  const { error } = await service.auth.admin.deleteUser(input.data.user);
  await record(!error);
  if (error) {
    console.error("Account deletion failed", error.message);
    return { message: "auth.failed" };
  }
  revalidatePath("/admin", "layout");
  redirect("/admin/users");
}
