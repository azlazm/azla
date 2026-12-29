import type { PaymentAdmin } from "@/components/admin/payments";
import { PremiumAccounts } from "@/components/admin/users";
import { requireAdmin } from "@/lib/admin/guard";
import { createServiceClient } from "@/lib/supabase/admin";
import type { Capacity, PaymentRow, Plan, PremiumRow } from "@/lib/premium/types";

const filters = ["pending", "approved", "rejected"] as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { supabase, role } = await requireAdmin();
  const wanted = (await searchParams).status;
  const filter = filters.find((f) => f === wanted) ?? "pending";
  const { data, error } = await supabase.rpc("admin_premium_list");
  if (error) throw new Error("Could not load Premium accounts");

  // Payments, proofs and QRIS are for the Super Admin only.
  let payments: PaymentAdmin | null = null;
  if (role === "super_admin") {
    const service = createServiceClient();
    if (!service) throw new Error("Server key is missing");
    const [list, plans, settings, capacity] = await Promise.all([
      supabase.rpc("admin_payments", { p_status: filter }),
      // Hidden plans are not visible through row level security, so the server key reads them.
      service.from("premium_plans").select("id, duration_days, price_minor, currency, is_active").order("duration_days", { nullsFirst: false }),
      supabase.from("payment_settings").select("qris_path").single(),
      supabase.from("meeting_capacity_policies").select("tier, max_participants").order("max_participants"),
    ]);
    if (list.error) throw new Error("Could not load payments");
    const rows = list.data as Omit<PaymentRow, "proof_url">[];
    const signed = rows.length ? (await supabase.storage.from("payment-proofs").createSignedUrls(rows.map((r) => r.proof_path), 600)).data ?? [] : [];
    const urls = new Map(signed.map((s) => [s.path, s.signedUrl]));
    const path = settings.data?.qris_path as string | null | undefined;
    payments = {
      filter, capacity: (capacity.data ?? []) as Capacity[], plans: (plans.data ?? []) as Plan[],
      qris: path ? supabase.storage.from("qris").getPublicUrl(path).data.publicUrl : null,
      rows: rows.map((r) => ({ ...r, proof_url: urls.get(r.proof_path) ?? null })),
    };
  }
  return <PremiumAccounts rows={(data ?? []) as PremiumRow[]} payments={payments} />;
}
