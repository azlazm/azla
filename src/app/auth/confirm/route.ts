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
  // Google sign-in passes through here too, so a restricted account must be caught here as well.
  if (ok && supabase && (await supabase.rpc("my_account_blocked")).data === true) redirect("/suspended");
  const failure = query.get("error_code") === "user_banned" ? "suspended" : "link";
  redirect(ok ? safeNext(query.get("next")) : `/sign-in?error=${failure}`);
}
