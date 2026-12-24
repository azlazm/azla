import { z } from "zod";

export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const password = z.string().min(8).max(72).regex(/[A-Za-z]/).regex(/[0-9]/);
export const displayName = z.string().trim().min(1).max(60);

export const signInSchema = z.object({ email, password: z.string().min(1).max(72) });
export const registerSchema = z.object({ email, password, displayName });

/** Only same-site relative paths may be used after a redirect. */
export function safeNext(value: string | null, fallback = "/app") {
  return value && /^\/(?![/\\])[\w\-./]*$/.test(value) ? value : fallback;
}
