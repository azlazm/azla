import { redirect } from "next/navigation";
import { AdminLogin, type Step } from "@/components/admin/login";
import { hasRecentTotp } from "@/lib/admin/guard";
import { createClient } from "@/lib/supabase/server";

export const metadata = { robots: { index: false, follow: false } };

export default async function Page() {
  const supabase = await createClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  let step: Step = { name: "password" };
  if (supabase && claims) {
    const { data: role } = await supabase.rpc("my_admin_role");
    if (role === "admin" || role === "super_admin") {
      if (hasRecentTotp(claims)) redirect("/admin/dashboard");
      const { data } = await supabase.auth.mfa.listFactors();
      const verified = data?.totp[0];
      step = verified ? { name: "code", factorId: verified.id } : { name: "enroll" };
    }
  }
  return <AdminLogin step={step} />;
}
