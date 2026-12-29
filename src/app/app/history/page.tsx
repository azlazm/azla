import { HistoryPage } from "@/components/meetings/dashboard";
import { listMeetings } from "@/lib/meetings/queries";

export default async function Page() {
  const meetings = await listMeetings();
  return <HistoryPage items={meetings.filter((m) => m.status === "ended" || m.status === "cancelled")} />;
}
