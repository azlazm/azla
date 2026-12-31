/** Public switches. Each feature appears only once its service is set up, so there is no dead button. */
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
export const GOOGLE_SIGN_IN = process.env.NEXT_PUBLIC_GOOGLE_SIGNIN === "1";

/** The single-use token the Turnstile widget puts into its form. Supabase checks it, not this app. */
export function captchaToken(form: FormData) {
  const value = form.get("cf-turnstile-response");
  return typeof value === "string" && value.length > 0 && value.length <= 2048 ? value : undefined;
}

/** Sign-in may only come back to an address this app is served from. */
export function returnOrigin(origin: string | null, siteUrl: string) {
  const site = new URL(siteUrl).origin;
  return origin && [site, "https://azla.vercel.app"].includes(origin) ? origin : site;
}

/** Why an e-mail could not be sent, or null when the error is about something else. */
export function mailProblem(error: { code?: string; status?: number; message?: string }) {
  if (error.code === "over_email_send_rate_limit") return "auth.emailLimit" as const;
  if (error.code === "email_address_not_authorized") return "auth.emailBlocked" as const;
  return /sending .*(e-?mail)/i.test(error.message ?? "") ? ("auth.emailFailed" as const) : null;
}
