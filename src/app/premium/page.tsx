import { PremiumView } from "@/components/premium";
import { loadPremium } from "@/lib/premium/load";

export default async function Page() {
  const { premium, plans, capacity } = await loadPremium();
  return <PremiumView premium={premium} plans={plans} capacity={capacity} />;
}
