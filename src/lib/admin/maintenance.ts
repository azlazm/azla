"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/auth/actions";
import { closeAllRooms } from "@/lib/livekit";
import { requireAdmin } from "./guard";
import { origin } from "./request";

export async function saveMaintenance(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({ enabled: z.enum(["on", "off"]), message: z.string().trim().max(500), disconnect: z.literal("on").optional() })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  // Checked here, and again by the database function.
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const enabled = input.data.enabled === "on";
  const { error } = await supabase.rpc("admin_set_maintenance", { p_enabled: enabled, p_message: input.data.message, p_ip: ip, p_request: request });
  if (error) return { message: "auth.failed" };
  // The block is saved first, so nobody can come back after being disconnected.
  const disconnected = !enabled || !input.data.disconnect || (await closeAllRooms());
  revalidatePath("/", "layout");
  return disconnected ? { message: "account.saved", ok: true } : { message: "maint.videoFailed" };
}
