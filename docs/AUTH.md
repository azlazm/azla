# Sign-in security

Supabase Auth stays the only sign-in system. Existing accounts, IDs, roles and Premium are unchanged.

## Order matters
Turning on CAPTCHA in Supabase **before** the site sends tokens locks everyone out, administrators included.

1. Run `supabase/migrations/0034_google_name.sql` in the SQL Editor.
2. Cloudflare > Turnstile > add widget. Hostnames: `azlazm.my.id`, `azla.vercel.app`, `localhost`.
3. Vercel (Production): `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = the site key. Deploy.
4. Check that the widget shows on `/sign-in` and `/admin/login`.
5. Keep that admin tab signed in. Supabase > Authentication > Attack Protection > enable CAPTCHA,
   provider Turnstile, paste the secret key.
6. Test sign-in in a private window. If it fails, switch CAPTCHA off again in Supabase.

## Google
1. Google Cloud Console > OAuth consent screen (app name, support e-mail, domain), then publish it.
2. Credentials > OAuth client ID > Web application. Authorised redirect URI:
   `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Supabase > Authentication > Providers > Google: paste client ID and secret, enable.
4. Supabase > URL Configuration must allow `https://azlazm.my.id/**` and `https://azla.vercel.app/**`.
5. Vercel: `NEXT_PUBLIC_GOOGLE_SIGNIN=1`, deploy.

## Brevo
1. Brevo: verify the sender (authenticate the domain with the DNS records Brevo shows), create an SMTP key.
2. Supabase > Authentication > Emails > SMTP: host `smtp-relay.brevo.com`, port 587, the SMTP login and key.
3. Keep "Confirm email" on. Under Rate Limits choose an hourly e-mail limit below Brevo's daily quota.

## Limits
- Turnstile is not proof of identity or of an e-mail address. Google sign-in does not use it.
- When e-mail cannot be sent, unconfirmed accounts stay unconfirmed. Google is the other way in.
- A "forgot password" delivery failure is shown to the person, which during an outage can reveal that
  the address has an account.
- Telegram verification is not implemented.
