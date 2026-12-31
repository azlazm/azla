import { BUILD_ID } from "@/lib/pwa/update";

export const dynamic = "force-dynamic";

/** The build that is live now. Public: it says nothing about anyone. */
export function GET() {
  return Response.json({ version: BUILD_ID }, { headers: { "Cache-Control": "no-store" } });
}
