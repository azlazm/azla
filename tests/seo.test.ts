import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import robots from "../src/app/robots";
import sitemap from "../src/app/sitemap";
import { jsonLd, PRIVATE_SECTIONS, PUBLIC_PATHS, SITE } from "../src/lib/seo";

describe("search engines", () => {
  it("lists only public pages in the sitemap", () => {
    expect(sitemap().map((e) => e.url)).toEqual(PUBLIC_PATHS.map((p) => `${SITE}${p}`));
    for (const path of PUBLIC_PATHS) expect(PRIVATE_SECTIONS.includes(path.split("/")[1])).toBe(false);
  });
  it("keeps the public pages crawlable and points to the sitemap", () => {
    expect(robots().sitemap).toBe(`${SITE}/sitemap.xml`);
    expect(robots().rules).toEqual({ userAgent: "*", allow: "/", disallow: ["/api/", "/auth/"] });
  });
  it("keeps pricing and the sitemap itself out of search results", () => {
    expect(PUBLIC_PATHS).not.toContain("/pricing");
    expect(readFileSync("src/app/pricing/page.tsx", "utf8")).toContain("robots: { index: false, follow: true }");
    expect(readFileSync("next.config.ts", "utf8")).toContain('source: "/sitemap.xml", headers: [{ key: "X-Robots-Tag", value: "noindex" }]');
  });
  it("writes valid structured data", () => {
    const [site, organization] = JSON.parse(jsonLd())["@graph"];
    expect([site.url, organization.logo]).toEqual([`${SITE}/`, `${SITE}/icons/icon-512.png`]);
  });
});
