import { redirect } from "next/navigation";
import { AcceptView } from "@/components/meetings/invites";
import { inviteCode } from "@/lib/meetings/invite-schema";
import { createClient } from "@/lib/supabase/server";

export const metadata = { robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code;
  const supabase = await createClient();
  if (!supabase || !(await supabase.auth.getClaims()).data?.claims) redirect(`/sign-in?next=/i/${encodeURIComponent(code)}`);
  const valid = inviteCode.safeParse(code).success;
  const preview = valid ? (await supabase.rpc("invite_preview", { p_code: code })).data : null;
  return <AcceptView code={code} preview={(preview as { title: string; host: string } | null) ?? null} />;
}
