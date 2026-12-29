import { HistoryView } from "@/components/premium";
import { loadPremium } from "@/lib/premium/load";

export default async function Page() {
  const { premium } = await loadPremium();
  return <HistoryView premium={premium} />;
}
