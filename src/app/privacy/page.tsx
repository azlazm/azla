import { PrivacyPolicy } from "@/components/privacy";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("/privacy", "Privacy Policy — AZLA", "What AZLA keeps about you, why, and who processes it.");

export default function Page() {
  return <PrivacyPolicy email={process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? ""} />;
}
