import "server-only";
import { headers } from "next/headers";

/** Where a request came from, for the audit trail. */
export async function origin() {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0].trim() || "unknown", request: h.get("x-vercel-id") ?? crypto.randomUUID() };
}
