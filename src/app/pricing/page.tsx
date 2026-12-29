import { PricingView } from "@/components/premium";
import { publicCapacity, publicPlans } from "@/lib/premium/plans";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <PricingView plans={await publicPlans()} capacity={await publicCapacity()} />;
}
