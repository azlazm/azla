import { AuthForm } from "@/components/auth/forms";
import { createClient } from "@/lib/supabase/server";

export default async function Page() {
  const supabase = await createClient();
  let factorId: string | undefined;
  if (supabase) {
    const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (level?.currentLevel !== "aal2" && level?.nextLevel === "aal2") factorId = (await supabase.auth.mfa.listFactors()).data?.totp[0]?.id;
  }
  return <AuthForm mode="reset" factorId={factorId} />;
}
