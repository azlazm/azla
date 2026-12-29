import { VideoView } from "@/components/admin/video";
import { requireAdmin } from "@/lib/admin/guard";
import { liveStats } from "@/lib/livekit";
import { missingHmsVariables } from "@/lib/video/hms";
import type { VideoSettings } from "@/lib/video/types";

export default async function Page() {
  const { supabase } = await requireAdmin();
  // Asking LiveKit for its room list uses no participant minutes.
  const [{ data, error }, livekit] = await Promise.all([supabase.rpc("admin_video_providers"), liveStats()]);
  return <VideoView settings={error ? null : (data as VideoSettings)} missing={missingHmsVariables()} livekit={livekit !== null} />;
}
