"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/auth/actions";
import type { MessageKey } from "@/lib/i18n/en";
import { createClient } from "@/lib/supabase/server";
import { paymentSchema } from "./schema";

const problems: Record<string, MessageKey> = {
  note_required: "pay.noteRequired", proof_required: "pay.proofRequired", payments_closed: "pay.closed",
  price_changed: "pay.priceChanged", already_lifetime: "premium.alreadyLifetime", already_pending: "pay.alreadyPending",
  rate_limited: "auth.rateLimited",
};

export async function submitPayment(values: unknown): Promise<FormState> {
  const input = paymentSchema.safeParse(values);
  if (!input.success) return { message: "pay.incomplete" };
  const supabase = await createClient();
  if (!supabase || !(await supabase.auth.getClaims()).data?.claims) redirect("/sign-in");
  const { plan, amount, proof, note } = input.data;
  const { error } = await supabase.rpc("submit_payment", { p_plan: plan, p_amount: amount, p_proof: proof, p_note: note });
  if (error) return { message: problems[error.message] ?? "auth.failed" };
  revalidatePath("/premium", "layout");
  return { message: "pay.sent", ok: true };
}
