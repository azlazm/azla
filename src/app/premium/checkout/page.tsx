import { CheckoutView } from "@/components/premium";
import { loadPremium } from "@/lib/premium/load";

export default async function Page({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { supabase, userId, premium, plans } = await loadPremium();
  const wanted = (await searchParams).plan;
  const path = (await supabase.from("payment_settings").select("qris_path").single()).data?.qris_path as string | null | undefined;
  const qris = path ? supabase.storage.from("qris").getPublicUrl(path).data.publicUrl : null;
  return <CheckoutView key={wanted} plan={plans.find((p) => p.id === wanted) ?? null} qris={qris} premium={premium} userId={userId} />;
}
