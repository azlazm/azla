import { PricingView } from "@/components/premium";
import { publicCapacity, publicPlans } from "@/lib/premium/plans";
import { pageMeta } from "@/lib/seo";

// Open to everyone, but kept out of search results so that only the home page introduces AZLA.
export const metadata = { ...pageMeta("/pricing", "Pricing — AZLA", "AZLA plans: free video meetings and Premium options."), robots: { index: false, follow: true } };

export const dynamic = "force-dynamic";

export default async function Page() {
  return <PricingView plans={await publicPlans()} capacity={await publicCapacity()} />;
}
