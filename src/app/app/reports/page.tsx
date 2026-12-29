import { ReportsPage } from "@/components/meetings/reports-page";
import { listMeetings, session } from "@/lib/meetings/queries";
import type { Person } from "@/lib/meetings/types";

export default async function Page({ searchParams }: { searchParams: Promise<{ meeting?: string }> }) {
  const { supabase, userId } = await session();
  const meetings = (await listMeetings()).filter((m) => m.status === "live" || m.status === "ended").slice(0, 20);
  const wanted = (await searchParams).meeting;
  const selected = meetings.find((m) => m.id === wanted)?.id ?? null;
  const people = selected ? ((await supabase.rpc("meeting_people", { p_meeting: selected })).data ?? []) as Person[] : [];
  return <ReportsPage meetings={meetings} selected={selected} people={people.filter((p) => p.user_id !== userId)} />;
}
