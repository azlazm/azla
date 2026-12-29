"use server";

import { hmsRooms } from "@/lib/video/hms";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/auth/actions";
import { closeRoom, muteSource, syncRoom } from "@/lib/livekit";
import { messageSchema, sendResults } from "./chat";
import { moderationTargets, type ModerationAction } from "./media";
import type { MessageKey } from "@/lib/i18n/en";
import { createClient } from "@/lib/supabase/server";
import { createSchema, manageActions, parseCode, settingKeys, type ManageAction, type SettingKey } from "./schemas";
import type { Person } from "./types";

async function db() {
  const supabase = await createClient();
  if (!supabase) redirect("/sign-in");
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/sign-in");
  return supabase;
}

export async function createMeeting(_: FormState, form: FormData): Promise<FormState> {
  const input = createSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "auth.invalid" };
  const supabase = await db();
  const v = input.data;
  const { data, error } = await supabase.rpc("create_meeting", {
    p_title: v.title, p_password: v.password, p_waiting_room: v.waitingRoom,
    p_starts_at: v.startsAt ?? null, p_duration: v.duration, p_timezone: v.timezone,
  });
  if (error) return { message: error.message.includes("maintenance") ? "maint.blocked" : error.message.includes("rate_limited") ? "auth.rateLimited" : error.message.includes("past_time") ? "meeting.pastTime" : "auth.failed" };
  redirect(`/m/${data}`);
}

export async function startPersonal() {
  const supabase = await db();
  const { data, error } = await supabase.rpc("start_personal_meeting");
  redirect(error ? "/app" : `/m/${data}`);
}

export async function openByCode(_: FormState, form: FormData): Promise<FormState> {
  const code = parseCode(String(form.get("code") ?? ""));
  if (!code) return { message: "meeting.badCode" };
  redirect(`/m/${code}`);
}

const results: Record<string, MessageKey> = {
  not_found: "meeting.notFound", ended: "meeting.ended", locked: "meeting.locked", wrong_password: "meeting.wrongPassword",
  rate_limited: "auth.rateLimited", invite_only: "meeting.inviteOnly", removed: "meeting.removed", rejected: "meeting.rejected",
};

export async function joinMeeting(_: FormState, form: FormData): Promise<FormState> {
  const code = parseCode(String(form.get("code") ?? ""));
  if (!code) return { message: "meeting.badCode" };
  const supabase = await db();
  const { data, error } = await supabase.rpc("join_meeting", { p_code: code, p_password: String(form.get("password") ?? "").slice(0, 64) });
  if (error) return { message: error.message.includes("maintenance") ? "maint.blocked" : "auth.failed" };
  revalidatePath(`/m/${code}`);
  return results[data as string] ? { message: results[data as string] } : { ok: true };
}

const manage = z.object({ meeting: z.uuid(), user: z.uuid(), action: z.enum(manageActions) });
export async function manageParticipant(meeting: string, user: string, action: ManageAction): Promise<boolean> {
  const input = manage.safeParse({ meeting, user, action });
  if (!input.success) return false;
  const supabase = await db();
  const { error } = await supabase.rpc("manage_participant", { p_meeting: meeting, p_user: user, p_action: action });
  const synced = !error && (await syncRoom(supabase, meeting));
  revalidatePath("/m/[code]", "page");
  return synced;
}

const presenter = z.object({ meeting: z.uuid(), user: z.uuid(), value: z.boolean() });
export async function setPresenter(meeting: string, user: string, value: boolean): Promise<boolean> {
  if (!presenter.safeParse({ meeting, user, value }).success) return false;
  const supabase = await db();
  const { error } = await supabase.rpc("set_presenter", { p_meeting: meeting, p_user: user, p_on: value });
  const synced = !error && (await syncRoom(supabase, meeting));
  revalidatePath("/m/[code]", "page");
  return synced;
}

const setting = z.object({ meeting: z.uuid(), key: z.enum(settingKeys), value: z.boolean() });
export async function updateSetting(meeting: string, key: SettingKey, value: boolean): Promise<boolean> {
  if (!setting.safeParse({ meeting, key, value }).success) return false;
  const supabase = await db();
  const { error } = await supabase.rpc("update_meeting", { p_meeting: meeting, p_key: key, p_value: value });
  const synced = !error && (await syncRoom(supabase, meeting));
  revalidatePath("/m/[code]", "page");
  return synced;
}

export async function endMeeting(meeting: string): Promise<boolean> {
  if (!z.uuid().safeParse(meeting).success) return false;
  const supabase = await db();
  const { error } = await supabase.rpc("end_meeting", { p_meeting: meeting });
  const closed = !error && (await closeRoom(meeting));
  revalidatePath("/app", "layout");
  revalidatePath("/m/[code]", "page");
  return closed;
}

/** Returns null when sent, otherwise the message to show. */
export async function sendMessage(meeting: string, body: string, recipient: string | null, kind: "text" | "reaction"): Promise<MessageKey | null> {
  const input = messageSchema.safeParse({ meeting, body, recipient, kind });
  if (!input.success) return "auth.invalid";
  const supabase = await db();
  const v = input.data;
  const { data, error } = await supabase.rpc("send_message", { p_meeting: v.meeting, p_body: v.body, p_recipient: v.recipient, p_kind: v.kind });
  if (error) return "auth.failed";
  return data === "sent" ? null : (sendResults[data as string] ?? "auth.failed");
}

const moderation = z.object({ meeting: z.uuid(), user: z.uuid().nullable(), action: z.enum(["mute", "stopVideo"]) });

/** Mutes microphones or stops cameras. `user` null means every ordinary participant. */
export async function moderate(meeting: string, user: string | null, action: ModerationAction): Promise<MessageKey | null> {
  if (!moderation.safeParse({ meeting, user, action }).success) return "auth.invalid";
  const supabase = await db();
  const actor = (await supabase.auth.getClaims()).data!.claims.sub;
  const [people, live] = await Promise.all([
    supabase.rpc("meeting_people", { p_meeting: meeting }),
    supabase.from("meetings").select("status").eq("id", meeting).single(),
  ]);
  const targets = live.data?.status === "live" ? moderationTargets((people.data ?? []) as Person[], actor, user) : null;
  if (!targets) return "auth.failed";
  // 100ms has no server-side mute in this integration; say so instead of pretending.
  if ((await hmsRooms(meeting))?.length) return "video.noRemoteMute";
  const count = await muteSource(meeting, targets, action === "mute" ? "microphone" : "camera");
  return count === null ? "auth.failed" : count === 0 ? "manage.nothingToStop" : null;
}

/** Called now and then by a moderator's open page. */
export async function enforceRoom(meeting: string): Promise<boolean> {
  if (!z.uuid().safeParse(meeting).success) return false;
  const supabase = await db();
  const actor = (await supabase.auth.getClaims()).data!.claims.sub;
  const { data, error } = await supabase.rpc("meeting_people", { p_meeting: meeting });
  const admitted = ((data ?? []) as Person[]).filter((p) => p.status === "admitted");
  // Only a moderator sees the full picture; never evict based on a partial or failed read.
  if (error || !admitted.some((p) => p.user_id === actor && p.role !== "participant")) return false;
  // Also re-applies permissions, so an old token cannot keep a right that was taken back.
  return syncRoom(supabase, meeting);
}
