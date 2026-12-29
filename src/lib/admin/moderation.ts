"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/auth/actions";
import { closeRoom } from "@/lib/livekit";
import { requireAdmin } from "./guard";
import { origin } from "./request";
import { reportStatuses } from "./types";

// requireAdmin checks the session here; every database function checks it again.
const reason = z.string().trim().min(3).max(500);

export async function closeMeeting(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({ meeting: z.uuid(), action: z.enum(["end", "cancel"]), reason }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "moderation.reasonRequired" };
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const { meeting, action } = input.data;
  const { error } = await supabase.rpc("admin_close_meeting", { p_meeting: meeting, p_action: action, p_reason: input.data.reason, p_ip: ip, p_request: request });
  if (error) return { message: error.message.includes("wrong_status") ? "moderation.wrongStatus" : "auth.failed" };
  const disconnected = action === "cancel" || (await closeRoom(meeting));
  revalidatePath("/admin/meetings", "layout");
  return disconnected ? { message: "account.saved", ok: true } : { message: "moderation.videoFailed" };
}

export async function publishAnnouncement(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({
    title: z.string().trim().min(3).max(120), message: z.string().trim().min(3).max(1000),
    link: z.string().trim().max(200).regex(/^(\/[A-Za-z0-9_-][A-Za-z0-9_/?=&.-]*)?$/), audience: z.enum(["all", "premium"]),
  }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "announce.invalid" };
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const v = input.data;
  const { error } = await supabase.rpc("admin_publish_announcement", { p_title: v.title, p_message: v.message, p_link: v.link, p_audience: v.audience, p_ip: ip, p_request: request });
  if (error) return { message: error.message.includes("duplicate") ? "announce.duplicate" : "auth.failed" };
  revalidatePath("/admin/announcements");
  return { message: "announce.published", ok: true };
}

export async function reviewReport(_: FormState, form: FormData): Promise<FormState> {
  const input = z.object({ id: z.coerce.number().int().positive(), status: z.enum(reportStatuses), notes: reason.max(1000) }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "moderation.reasonRequired" };
  const { supabase } = await requireAdmin();
  const { ip, request } = await origin();
  const { error } = await supabase.rpc("admin_review_report", { p_id: input.data.id, p_status: input.data.status, p_notes: input.data.notes, p_ip: ip, p_request: request });
  if (error) return { message: "auth.failed" };
  revalidatePath("/admin/reports");
  return { message: "account.saved", ok: true };
}
