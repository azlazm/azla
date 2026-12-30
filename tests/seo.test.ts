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
  it("writes valid structured data", () => {
    expect(JSON.parse(jsonLd()).url).toBe(`${SITE}/`);
  });
});
