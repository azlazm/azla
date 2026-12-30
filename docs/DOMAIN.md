# Moving AZLA to https://azlazm.my.id

Hosting stays on the same Vercel project. `azla.vercel.app` stays as it is: **do not redirect it**
while installed APKs still open it, or they will show a browser bar.

## Order
1. Buy the domain.
2. Vercel > project `azla` > Settings > Domains > Add `azlazm.my.id`. Copy the DNS record Vercel shows.
3. Add exactly that record where the domain's DNS is managed. Wait until Vercel says "Valid Configuration"
   (the HTTPS certificate is issued by Vercel). Do not add a redirect between the two domains.
4. Supabase > Authentication > URL Configuration: add `https://azlazm.my.id/**` to Redirect URLs
   (keep the old entry), then set Site URL to `https://azlazm.my.id`.
5. Set `NEXT_PUBLIC_SITE_URL=https://azlazm.my.id` for Production on Vercel and deploy
   (`bash scripts/deploy.sh`). The value is read at build time.
6. Check `/`, `/robots.txt`, `/sitemap.xml`, `/.well-known/assetlinks.json`, sign-up email and password reset.

## Google Search Console
1. Add property > Domain > `azlazm.my.id`.
2. Add the TXT record Google shows at the DNS manager, then Verify.
3. Sitemaps > submit `https://azlazm.my.id/sitemap.xml`.
4. URL inspection > `/` and `/pricing` > Request indexing.
5. Watch the Pages (indexing) report. Indexing can take days or weeks and is not guaranteed.

## Android APK
Installed APKs keep opening `azla.vercel.app` and keep working. For the new domain build an update with the
same package name and the **same keystore**: in `~/azla-android/twa-manifest.json` change `host`, `iconUrl`,
`maskableIconUrl`, `webManifestUrl` and `fullScopeUrl` to the new domain, add
`"additionalTrustedOrigins": ["azla.vercel.app"]`, then `bubblewrap update && bubblewrap build`.
Back up the folder first.
