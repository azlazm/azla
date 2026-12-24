import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { safeNext } from "@/lib/auth/schemas";
import { createClient } from "@/lib/supabase/server";

/** Target of verification and password recovery links. */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const code = query.get("code");
  const tokenHash = query.get("token_hash");
  const type = query.get("type");
  const supabase = await createClient();
  let ok = false;
  if (supabase && code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (supabase && tokenHash && (type === "email" || type === "recovery"))
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  redirect(ok ? safeNext(query.get("next")) : "/sign-in?error=link");
}
