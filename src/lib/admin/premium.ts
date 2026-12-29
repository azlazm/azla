"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/auth/actions";
import type { MessageKey } from "@/lib/i18n/en";
import { requireAdmin } from "./guard";
import { planIds } from "@/lib/premium/types";
import { endOfDay } from "@/lib/time";
import { origin } from "./request";

// The database allows only a Super Admin, whatever the browser sends.
const note = z.string().trim().min(3).max(500);

function problem(message: string): MessageKey {
  if (message.includes("already_lifetime")) return "premium.alreadyLifetime";
  if (message.includes("nothing_to_revoke")) return "premium.nothingToRevoke";
  if (message.includes("not_active")) return "users.roleNeedsActive";
  if (message.includes("past_time")) return "premium.badDate";
  if (message.includes("bad_price")) return "pay.badPrice";
  if (message.includes("already_reviewed")) return "pay.alreadyReviewed";
  if (message.includes("privilege") || message.includes("permission")) return "users.notAllowed";
  return "auth.failed";
}

export async function grantPremium(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({ user: z.uuid(), note, period: z.enum(["30", "365", "custom", "lifetime"]), until: z.string().max(10) })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "users.reasonRequired" };
  const v = input.data;
  if (v.period === "custom" && !z.iso.date().safeParse(v.until).success) return { message: "premium.badDate" };
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const { error } = await supabase.rpc("admin_grant_premium", {
    p_user: v.user, p_note: v.note,
    p_days: v.period === "30" || v.period === "365" ? Number(v.period) : null,
    p_until: v.period === "custom" ? endOfDay(v.until) : null,
    p_lifetime: v.period === "lifetime", p_ip: ip, p_request: request,
  });
  if (error) return { message: problem(error.message) };
  revalidatePath("/admin", "layout");
  return { message: "account.saved", ok: true };
}

export async function revokePremium(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({ user: z.uuid(), note }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "users.reasonRequired" };
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const { error } = await supabase.rpc("admin_revoke_premium", { p_user: input.data.user, p_note: input.data.note, p_ip: ip, p_request: request });
  if (error) return { message: problem(error.message) };
  revalidatePath("/admin", "layout");
  return { message: "account.saved", ok: true };
}

export async function setPlan(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({ plan: z.enum(planIds), price: z.string().trim().regex(/^\d{0,9}$/) }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "pay.badPrice" };
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const { error } = await supabase.rpc("admin_set_plan", {
    p_plan: input.data.plan, p_price: input.data.price === "" ? null : Number(input.data.price),
    p_active: form.get("active") === "on", p_ip: ip, p_request: request,
  });
  if (error) return { message: problem(error.message) };
  revalidatePath("/", "layout");
  return { message: "account.saved", ok: true };
}

/** The browser has already uploaded the file with the Super Admin's session; storage rules checked it. */
export async function setQris(path: string): Promise<FormState> {
  if (!z.string().regex(/^[0-9a-f-]{36}\.(jpg|png|webp)$/).safeParse(path).success) return { message: "account.badImage" };
  const { supabase } = await requireAdmin();
  const old = (await supabase.from("payment_settings").select("qris_path").single()).data?.qris_path as string | null;
  const { ip, request } = await origin();
  const { error } = await supabase.rpc("admin_set_qris", { p_path: path, p_ip: ip, p_request: request });
  if (error) return { message: problem(error.message) };
  if (old && old !== path) await supabase.storage.from("qris").remove([old]);
  revalidatePath("/", "layout");
  return { message: "account.saved", ok: true };
}

export async function reviewPayment(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({ id: z.coerce.number().int().positive(), decision: z.enum(["approve", "reject"]), note: z.string().max(500) })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const { error } = await supabase.rpc("admin_review_payment", {
    p_id: input.data.id, p_approve: input.data.decision === "approve", p_note: input.data.note, p_ip: ip, p_request: request,
  });
  if (error) return { message: problem(error.message) };
  revalidatePath("/admin", "layout");
  return { message: "account.saved", ok: true };
}

export async function setCapacity(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({ tier: z.enum(["free", "premium", "platform"]), max: z.coerce.number().int().min(2).max(1000) })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "invite.badCapacity" };
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const { error } = await supabase.rpc("admin_set_capacity", { p_tier: input.data.tier, p_max: input.data.max, p_ip: ip, p_request: request });
  if (error) return { message: problem(error.message) };
  revalidatePath("/", "layout");
  return { message: "account.saved", ok: true };
}
