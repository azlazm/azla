"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/auth/actions";
import { createServiceClient } from "@/lib/supabase/admin";
import { requireAdmin } from "./guard";
import { origin } from "./request";

const schema = z.object({
  id: z.coerce.number().int().positive(), status: z.enum(["under_review", "approved", "rejected"]), response: z.string().trim().max(2000),
});

/** The database checks the role, the hierarchy and any newer restriction. */
export async function reviewAppeal(_: FormState, form: FormData): Promise<FormState> {
  const input = schema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "appeal.responseRequired" };
  const v = input.data;
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const { data, error } = await supabase.rpc("admin_review_appeal", { p_id: v.id, p_status: v.status, p_response: v.response, p_ip: ip, p_request: request });
  if (error) {
    if (error.message.includes("reason_required")) return { message: "appeal.responseRequired" };
    if (error.message.includes("already_reviewed")) return { message: "pay.alreadyReviewed" };
    if (error.code === "42501") return { message: "users.notAllowed" };
    return { message: "auth.failed" };
  }
  const result = data as { activated: boolean; user: string };
  revalidatePath("/admin", "layout");
  if (v.status !== "approved") return { message: "account.saved", ok: true };
  if (!result.activated) return { message: "appeal.stillRestricted", ok: true };
  // Accounts restricted before appeals existed may still be blocked from signing in.
  const service = createServiceClient();
  const lifted = service ? !(await service.auth.admin.updateUserById(result.user, { ban_duration: "none" })).error : false;
  return lifted ? { message: "account.saved", ok: true } : { message: "users.partial" };
}
