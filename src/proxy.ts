import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/lib/env";

/** Refreshes the session cookie and keeps signed-out visitors out of protected pages. */
export async function proxy(request: NextRequest) {
  const env = getEnv();
  const toSignIn = () => NextResponse.redirect(new URL("/sign-in", request.url));
  const isProtected = /^\/(app|reset-password)(\/|$)/.test(request.nextUrl.pathname);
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
  const { data } = await supabase.auth.getClaims();
  if (data?.claims || !isProtected) return response;
  const redirect = toSignIn();
  response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  return redirect;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
