import { Dashboard } from "@/components/meetings/dashboard";
import { getEnv } from "@/lib/env";
import { listMeetings, session } from "@/lib/meetings/queries";

export default async function Page() {
  const { supabase, userId } = await session();
  const [{ data: profile }, meetings] = await Promise.all([
    supabase.from("profiles").select("display_name, personal_meeting_id").eq("id", userId).single(),
    listMeetings(),
  ]);
  const upcoming = meetings.filter((m) => m.status === "scheduled").sort((a, b) => (a.starts_at ?? "").localeCompare(b.starts_at ?? ""));
  const recent = meetings.filter((m) => m.status !== "scheduled").slice(0, 5);
  return <Dashboard name={profile?.display_name ?? ""} pmi={profile?.personal_meeting_id ?? ""} siteUrl={getEnv()!.siteUrl} upcoming={upcoming} recent={recent} />;
}
