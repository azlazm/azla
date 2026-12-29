"use server";

import { z } from "zod";
import type { FormState } from "@/lib/auth/actions";
import { reportReasons } from "./report-schema";
import { session } from "./queries";

const schema = z.object({
  meeting: z.uuid(), user: z.union([z.uuid(), z.literal("")]).transform((v) => v || null),
  reason: z.enum(reportReasons), description: z.string().trim().min(10).max(1000),
});

export async function submitReport(_: FormState, form: FormData): Promise<FormState> {
  const input = schema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "userReport.invalid" };
  const { supabase } = await session();
  const { error } = await supabase.rpc("submit_report", {
    p_meeting: input.data.meeting, p_user: input.data.user, p_reason: input.data.reason, p_description: input.data.description,
  });
  if (error) return { message: error.message.includes("rate_limited") ? "auth.rateLimited" : "auth.failed" };
  return { message: "userReport.sent", ok: true };
}
