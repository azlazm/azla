import { AnnouncementsView } from "@/components/admin/announcements";
import { requireAdmin } from "@/lib/admin/guard";
import type { Announcement } from "@/lib/admin/types";

export default async function Page() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_announcements");
  return <AnnouncementsView items={error ? null : (data as Announcement[])} />;
}
