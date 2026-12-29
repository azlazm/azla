"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/auth/actions";
import type { MessageKey } from "@/lib/i18n/en";
import { createClient } from "@/lib/supabase/server";
import { inviteCode, inviteSchema, accessSchema } from "./invite-schema";

// Permissions, limits and expiry are all decided by the database functions.
async function db() {
  const supabase = await createClient();
  if (!supabase || !(await supabase.auth.getClaims()).data?.claims) redirect("/sign-in");
  return supabase;
}

export async function createInvite(_: FormState, form: FormData): Promise<FormState> {
  const input = inviteSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  const v = input.data;
  const supabase = await db();
  const { error } = await supabase.rpc("create_invite", {
    p_meeting: v.meeting, p_label: v.label, p_max_uses: v.maxUses, p_hours: v.hours, p_needs_approval: v.approval,
  });
  if (error) return { message: error.message.includes("too_many") ? "invite.tooMany" : "auth.failed" };
  revalidatePath("/m/[code]/invites", "page");
  return { message: "account.saved", ok: true };
}

export async function revokeInvite(id: string): Promise<boolean> {
  if (!z.uuid().safeParse(id).success) return false;
  const supabase = await db();
  const { error } = await supabase.rpc("revoke_invite", { p_invite: id });
  revalidatePath("/m/[code]/invites", "page");
  return !error;
}

export async function setAccess(_: FormState, form: FormData): Promise<FormState> {
  const input = accessSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await db();
  const { error } = await supabase.rpc("set_access", { p_meeting: input.data.meeting, p_invite_only: input.data.inviteOnly, p_max: input.data.max });
  if (error) return { message: "auth.failed" };
  revalidatePath("/m/[code]/invites", "page");
  return { message: "account.saved", ok: true };
}

const refusals: Record<string, MessageKey> = {
  not_found: "invite.invalid", revoked: "invite.invalid", expired: "invite.expired", used_up: "invite.usedUp",
  ended: "meeting.ended", locked: "meeting.locked", rate_limited: "auth.rateLimited",
};

export async function acceptInvite(_: FormState, form: FormData): Promise<FormState> {
  const code = inviteCode.safeParse(form.get("code"));
  if (!code.success) return { message: "invite.invalid" };
  const supabase = await db();
  const { data, error } = await supabase.rpc("redeem_invite", { p_code: code.data });
  if (error) return { message: error.message.includes("maintenance") ? "maint.blocked" : "auth.failed" };
  const result = data as { result: string; code?: string };
  // Admitted, waiting, rejected and removed are all explained by the meeting page.
  if (result.code) redirect(`/m/${result.code}`);
  return { message: refusals[result.result] ?? "auth.failed" };
}

/** Invites a registered account by email. The reply never says whether the account exists. */
export async function inviteUser(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({ meeting: z.uuid(), email: z.string().trim().max(254).pipe(z.email()) }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await db();
  const { error } = await supabase.rpc("invite_user", { p_meeting: input.data.meeting, p_email: input.data.email });
  if (error) return { message: error.message.includes("rate_limited") ? "auth.rateLimited" : error.message.includes("too_many") ? "invite.tooMany" : "auth.failed" };
  revalidatePath("/m/[code]/invites", "page");
  return { message: "invite.sent", ok: true };
}
