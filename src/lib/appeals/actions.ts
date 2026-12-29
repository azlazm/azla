"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/auth/actions";
import type { MessageKey } from "@/lib/i18n/en";
import { session } from "@/lib/meetings/queries";
import { createServiceClient } from "@/lib/supabase/admin";
import { appealLimits, isOwnAttachment } from "./schema";

const schema = z.object({
  subject: z.string().trim().min(appealLimits.subjectMin).max(appealLimits.subjectMax),
  message: z.string().trim().min(appealLimits.messageMin).max(appealLimits.messageMax),
  attachment: z.string().max(200),
});

function problem(message: string): MessageKey {
  if (message.includes("already_open")) return "appeal.alreadyOpen";
  if (message.includes("rate_limited")) return "appeal.limit";
  if (message.includes("not_restricted")) return "appeal.notAllowed";
  if (message.includes("bad_attachment")) return "appeal.badFile";
  if (message.includes("bad_value")) return "appeal.invalid";
  return "auth.failed";
}

/** The account is taken from the session. The database decides whether an appeal is allowed. */
export async function submitAppeal(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await session();
  const input = schema.safeParse(Object.fromEntries(form));
  const path = String(form.get("attachment") ?? "");
  const own = path !== "" && isOwnAttachment(path, userId);
  const error = !input.success || (path !== "" && !own) ? { message: "bad_value" }
    : (await supabase.rpc("submit_appeal", { p_subject: input.data.subject, p_message: input.data.message, p_attachment: path || null })).error;
  if (error) {
    // An upload that no appeal refers to would only use up the person's allowance.
    const service = own ? createServiceClient() : null;
    if (service) {
      const used = await service.from("account_appeals").select("id", { count: "exact", head: true }).eq("attachment_path", path);
      if (!used.error && used.count === 0) await service.storage.from("appeal-attachments").remove([path]);
    }
    return { message: problem(error.message) };
  }
  revalidatePath("/suspended");
  return { message: "appeal.sent", ok: true };
}
