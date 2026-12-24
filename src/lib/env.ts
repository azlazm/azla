import { z } from "zod";

const schema = z.object({
  url: z.url(),
  key: z.string().min(20).refine((k) => !k.startsWith("sb_secret_"), "Never expose a secret key"),
  siteUrl: z.url().default("http://localhost:3000"),
});

/** Public Supabase settings, or null while they are missing or invalid. */
export function getEnv() {
  const parsed = schema.safeParse({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL || undefined,
  });
  return parsed.success ? parsed.data : null;
}
