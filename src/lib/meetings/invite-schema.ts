import { z } from "zod";

export const useLimits = [10, 50, 100, 200, 500, 1000] as const;
export const expiryHours = [1, 24, 168, 720] as const;
export const inviteCode = z.string().regex(/^[0-9a-f]{32}$/);

// An empty choice means unlimited uses or no expiry.
const choice = (allowed: readonly number[]) =>
  z.string().transform((v) => (v === "" ? null : Number(v))).refine((v) => v === null || allowed.includes(v));

export const inviteSchema = z.object({
  meeting: z.uuid(), label: z.string().trim().max(60), maxUses: choice(useLimits), hours: choice(expiryHours),
  approval: z.literal("on").optional().transform(Boolean),
});

export const accessSchema = z.object({
  meeting: z.uuid(), inviteOnly: z.literal("on").optional().transform(Boolean),
  max: z.string().regex(/^\d{0,4}$/).transform((v) => (v === "" ? null : Number(v))).refine((v) => v === null || (v >= 2 && v <= 1000)),
});
