"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/auth/actions";
import { requireAdmin } from "./guard";
import { origin } from "./request";

const minutes = z.coerce.number().int().min(1).max(100000000);
const used = z.union([z.literal(""), z.coerce.number().int().min(0).max(100000000)]);

export async function saveVideo(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({
    enabled: z.literal("on").optional(), livekitLimit: minutes, reserve: z.coerce.number().int().min(0).max(100000000),
    backupLimit: minutes, livekitUsed: used, backupUsed: used, monthConfirmed: z.literal("on").optional(),
  }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  // A LiveKit figure counts only once the administrator has checked that it covers this month.
  if (input.data.livekitUsed !== "" && !input.data.monthConfirmed) return { message: "usage.mustConfirm" };
  // Checked here, and again by the database function.
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const v = input.data;
  const { error } = await supabase.rpc("admin_set_video", {
    p_enabled: v.enabled === "on", p_lk_limit: v.livekitLimit, p_reserve: v.reserve, p_backup_limit: v.backupLimit,
    p_lk_used: v.livekitUsed === "" ? null : v.livekitUsed, p_backup_used: v.backupUsed === "" ? null : v.backupUsed, p_ip: ip, p_request: request,
  });
  if (error) return { message: "auth.failed" };
  revalidatePath("/admin/video");
  return { message: "account.saved", ok: true };
}
