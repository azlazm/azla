import type { NextConfig } from "next";
import { PRIVATE_SECTIONS } from "./src/lib/seo";

// The backup video room is embedded, so it needs the camera, microphone and screen permissions too.
const subdomain = process.env.DIGITAL_SAMBA_SUBDOMAIN?.trim() ?? "";
const media = /^[a-z0-9-]+$/.test(subdomain) ? `(self "https://${subdomain}.digitalsamba.com")` : "(self)";

// One value per build, shared by the browser code and /api/version. Set once, so build workers agree.
const buildId = (process.env.AZLA_BUILD_ID ||= String(Date.now()));

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_BUILD_ID: buildId },
  poweredByHeader: false,
  // Keeps a visited or prefetched page for 30 seconds in this browser tab only.
  // Server actions that change data or cookies (including sign-out) clear it.
  experimental: { staleTimes: { dynamic: 30, static: 30 } },
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
      { key: "Permissions-Policy", value: `camera=${media}, microphone=${media}, display-capture=${media}, geolocation=()` },
    ] },
    // The sitemap stays readable for search engines but is not shown as a result of its own.
    { source: "/sitemap.xml", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
    // Signed-in pages, meeting rooms and invitations stay out of search results.
    { source: `/:section(${PRIVATE_SECTIONS.join("|")})/:rest*`, headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
};

export default nextConfig;
