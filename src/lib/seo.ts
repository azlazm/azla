import type { Metadata } from "next";

// What search engines see. The domain comes from NEXT_PUBLIC_SITE_URL, so changing it needs only a new build.
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://azlazm.my.id").replace(/\/+$/, "");
export const NAME = "AZLA";
export const TITLE = "AZLA — Video Conferencing";
export const DESCRIPTION = "Video meetings in your browser, with chat, screen sharing and a shared whiteboard.";

/** The only pages meant for search results. */
export const PUBLIC_PATHS = ["/", "/pricing", "/privacy"];
/** First path segments that must never appear in search results. */
export const PRIVATE_SECTIONS = ["api", "auth", "app", "admin", "m", "i", "join", "start", "premium", "sign-in", "register", "forgot-password", "reset-password", "suspended"];

export function pageMeta(path: string, title: string, description: string): Metadata {
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: NAME, url: path, title, description, images: [{ url: "/icons/icon-512.png", width: 512, height: 512, alt: NAME }] },
    twitter: { card: "summary", title, description, images: ["/icons/icon-512.png"] },
  };
}

/** Structured data for the home page. Only facts the site itself shows. */
export const jsonLd = () => JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: NAME, url: `${SITE}/`, description: DESCRIPTION }).replace(/</g, "\\u003c");
