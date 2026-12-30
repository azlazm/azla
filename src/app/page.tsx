import { Landing } from "@/components/landing";
import { SiteHeader } from "@/components/site-header";
import { DESCRIPTION, jsonLd, pageMeta, TITLE } from "@/lib/seo";

export const metadata = pageMeta("/", TITLE, DESCRIPTION);

export default function Home() {
  return (<><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} /><SiteHeader /><Landing /></>);
}
