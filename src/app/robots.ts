import type { MetadataRoute } from "next";
import { SITE } from "../lib/seo";

// Private pages are not listed here on purpose: they answer with "noindex" (next.config.ts),
// which a search engine can only read if it is allowed to fetch them.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/auth/"] }, sitemap: `${SITE}/sitemap.xml` };
}
