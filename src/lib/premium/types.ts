export type Entitlement = {
  id: number; starts_at: string; ends_at: string | null; source: "admin" | "payment"; revoked_at: string | null;
  note?: string | null; revoke_reason?: string | null;
};
export type Transaction = {
  id: number; created_at: string; plan_id: string; amount_minor: number; currency: string;
  status: "pending" | "approved" | "rejected" | "paid" | "failed" | "refunded";
  payer_note: string | null; review_note: string | null;
};
export type PremiumStatus = { active: boolean; lifetime: boolean; until: string | null; entitlements: Entitlement[] };
export type MyPremium = PremiumStatus & { transactions: Transaction[] };
export const planIds = ["monthly", "yearly", "lifetime"] as const;
export type PlanId = (typeof planIds)[number];
/** price_minor holds whole rupiah. duration_days null means lifetime. */
export type Plan = { id: PlanId; duration_days: number | null; price_minor: number | null; currency: string; is_active: boolean };
export type Capacity = { tier: "free" | "premium" | "platform"; max_participants: number };
export type PaymentRow = {
  id: number; user_id: string; email: string | null; display_name: string | null; plan_id: PlanId; amount_minor: number; currency: string;
  status: Transaction["status"]; payer_note: string | null; proof_path: string; review_note: string | null; created_at: string;
  proof_url: string | null;
};
export type PremiumRow = { id: string; email: string; display_name: string; lifetime: boolean; until: string | null };
