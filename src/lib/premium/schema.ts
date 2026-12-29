import { z } from "zod";
import { planIds } from "./types";

export const proofTypes: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const proofMaxBytes = 5 * 1024 * 1024;

export const validImage = (file: { type: string; size: number }, max = proofMaxBytes) =>
  Object.hasOwn(proofTypes, file.type) && file.size > 0 && file.size <= max;

/** Checked in the browser and again on the server; the database has the final say. */
export const paymentSchema = z.object({
  plan: z.enum(planIds),
  amount: z.number().int().positive(),
  proof: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/),
  note: z.string().trim().min(3).max(500),
});
