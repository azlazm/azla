import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/lib/env";

/** Refreshes the session cookie and keeps signed-out visitors out of protected pages. */
export async function proxy(request: NextRequest) {
  const env = getEnv();
  const toSignIn = () => {
    const url = new URL(request.nextUrl.pathname.startsWith("/admin") ? "/admin/login" : "/sign-in", request.url);
    if (/^\/(m|i)\//.test(request.nextUrl.pathname)) url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  };
  const isProtected = /^\/(app|m|i|premium|reset-password|admin(?!\/login))(\/|$)/.test(request.nextUrl.pathname);
  if (!env) return isProtected ? toSignIn() : NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        response.headers.set("Cache-Control", "private, no-store");
      },
    },
  });
  const started = performance.now();
  const { data } = await supabase.auth.getClaims();
  const signedIn = performance.now();
  if (!isProtected) return response;
  let redirect;
  if (!data?.claims) redirect = toSignIn();
  // Suspended, banned or deleted accounts are stopped before any protected page.
  else if ((await supabase.rpc("my_account_blocked")).data === true) redirect = NextResponse.redirect(new URL("/suspended", request.url));
  else {
    // Durations only, visible in the browser's network tab.
    response.headers.set("Server-Timing", `auth;dur=${Math.round(signedIn - started)}, account;dur=${Math.round(performance.now() - signedIn)}`);
    return response;
  }
  response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  return redirect;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|api/version).*)"] };
