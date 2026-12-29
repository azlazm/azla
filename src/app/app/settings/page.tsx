import { redirect } from "next/navigation";
import { Account } from "@/components/auth/account";
import { Settings } from "@/components/pages";
import { Diagnostics } from "@/components/diagnostics";
import { createClient } from "@/lib/supabase/server";

export default async function Page() {
  const supabase = await createClient();
  const { data: auth } = (await supabase?.auth.getClaims()) ?? { data: null };
  if (!supabase || !auth?.claims) redirect("/sign-in");
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_url, personal_meeting_id")
    .eq("id", auth.claims.sub)
    .single();
  return (
    <>
      <Settings />
      {profile && <Account profile={profile} />}
      <div className="mt-8"><Diagnostics /></div>
    </>
  );
}
