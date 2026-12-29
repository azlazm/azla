"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/auth/actions";
import { videoModes } from "@/lib/video/types";
import { requireAdmin } from "./guard";
import { origin } from "./request";

const minutes = z.coerce.number().int().min(1).max(100000000);
const used = z.union([z.literal(""), z.coerce.number().int().min(0).max(100000000)]);

export async function saveVideo(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({
    enabled: z.literal("on").optional(), mode: z.enum(videoModes), threshold: z.coerce.number().int().min(1).max(100),
    livekitLimit: minutes, hmsLimit: minutes, livekitUsed: used, hmsUsed: used,
  }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  // Checked here, and again by the database function.
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const v = input.data;
  const { error } = await supabase.rpc("admin_set_video_providers", {
    p_enabled: v.enabled === "on", p_mode: v.mode, p_threshold: v.threshold, p_lk_limit: v.livekitLimit, p_hms_limit: v.hmsLimit,
    p_lk_used: v.livekitUsed === "" ? null : v.livekitUsed, p_hms_used: v.hmsUsed === "" ? null : v.hmsUsed, p_ip: ip, p_request: request,
  });
  if (error) return { message: "auth.failed" };
  revalidatePath("/admin/video");
  return { message: "account.saved", ok: true };
}
