import { PricingView } from "@/components/premium";
import { publicCapacity, publicPlans } from "@/lib/premium/plans";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("/pricing", "Pricing — AZLA", "AZLA plans: free video meetings and Premium options.");

export const dynamic = "force-dynamic";

export default async function Page() {
  return <PricingView plans={await publicPlans()} capacity={await publicCapacity()} />;
}
