import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { exportColumns, isExportType, toCsv } from "@/lib/admin/csv";
import { hasRecentTotp } from "@/lib/admin/guard";
import { origin } from "@/lib/admin/request";
import { createClient } from "@/lib/supabase/server";
import { FALLBACK_ZONE } from "@/lib/time";

const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** CSV download for administrators. The database function checks the role again and records the export. */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  if (!supabase || !claims) return fail(401, "unauthorized");
  const { data: role } = await supabase.rpc("my_admin_role");
  if ((role !== "admin" && role !== "super_admin") || !hasRecentTotp(claims)) return fail(403, "forbidden");

  const query = request.nextUrl.searchParams;
  const type = query.get("type");
  const dates = z.object({ from: z.iso.date(), to: z.iso.date() }).safeParse({ from: query.get("from"), to: query.get("to") });
  if (!isExportType(type) || !dates.success) return fail(400, "invalid");

  const { ip, request: id } = await origin();
  const { data, error } = await supabase.rpc("admin_export", { p_type: type, p_from: dates.data.from, p_to: dates.data.to, p_ip: ip, p_request: id });
  if (error) {
    if (error.code === "42501") return fail(403, "forbidden");
    if (error.message.includes("too_many_rows")) return fail(413, "too_many_rows: choose a shorter date range");
    return fail(400, "failed");
  }
  return new NextResponse(toCsv(exportColumns[type], data as Record<string, unknown>[], FALLBACK_ZONE), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="azla-${type}-${dates.data.from}-${dates.data.to}.csv"`,
    },
  });
}
