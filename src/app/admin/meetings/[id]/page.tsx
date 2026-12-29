import { notFound } from "next/navigation";
import { z } from "zod";
import { MeetingDetailView } from "@/components/admin/meetings";
import { requireAdmin } from "@/lib/admin/guard";
import type { AdminMeetingDetail } from "@/lib/admin/types";
import { connectedIds } from "@/lib/livekit";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireAdmin();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const { data, error } = await supabase.rpc("admin_meeting", { p_meeting: id.data });
  if (error || !data) notFound();
  const meeting = data as AdminMeetingDetail;
  return <MeetingDetailView meeting={meeting} connected={meeting.status === "live" ? await connectedIds(meeting.id) : []} />;
}
