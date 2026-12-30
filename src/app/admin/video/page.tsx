import { VideoView, type VideoStatus } from "@/components/admin/video";
import type { LiveKitReport } from "@/lib/admin/livekit-report";
import { requireAdmin } from "@/lib/admin/guard";
import { missingSambaVariables } from "@/lib/video/samba";

export default async function Page() {
  const { supabase } = await requireAdmin();
  const [{ data, error }, report] = await Promise.all([supabase.rpc("admin_video_status"), supabase.rpc("admin_livekit_usage")]);
  return <VideoView status={error ? null : (data as VideoStatus)} report={report.error ? null : (report.data as LiveKitReport)} missing={missingSambaVariables()} />;
}
