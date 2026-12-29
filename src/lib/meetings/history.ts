"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { MessageKey } from "@/lib/i18n/en";
import { closeRoom } from "@/lib/livekit";
import { resetError } from "./history-logic";
import { session } from "./queries";
import { parseCode } from "./schemas";

/** `meeting` null clears the whole history. Meetings and codes are never deleted here. */
export async function clearHistory(meeting: string | null): Promise<boolean> {
  if (!z.uuid().nullable().safeParse(meeting).success) return false;
  const { supabase } = await session();
  const { error } = await supabase.rpc("clear_history", { p_meeting: meeting });
  if (error) return false;
  revalidatePath("/app", "layout");
  return true;
}

export async function resetMeetingCode(code: string): Promise<{ code: string } | { error: MessageKey }> {
  const current = parseCode(String(code));
  if (!current) return { error: "meeting.badCode" };
  const { supabase } = await session();
  const { data, error } = await supabase.rpc("reset_meeting_code", { p_code: current });
  if (error) return { error: resetError(error.message) };
  revalidatePath("/app", "layout");
  return { code: data as string };
}

/** Withdraws the meeting and its codes; the records stay. Separate from ending a meeting. */
export async function deleteMeeting(meeting: string): Promise<boolean> {
  if (!z.uuid().safeParse(meeting).success) return false;
  const { supabase } = await session();
  const { error } = await supabase.rpc("delete_meeting", { p_meeting: meeting });
  if (error) return false;
  await closeRoom(meeting);
  revalidatePath("/app", "layout");
  return true;
}
