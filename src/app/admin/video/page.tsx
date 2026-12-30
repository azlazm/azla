import { VideoView, type VideoStatus } from "@/components/admin/video";
import { requireAdmin } from "@/lib/admin/guard";
import { missingSambaVariables } from "@/lib/video/samba";

export default async function Page() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_video_status");
  return <VideoView status={error ? null : (data as VideoStatus)} missing={missingSambaVariables()} />;
}
