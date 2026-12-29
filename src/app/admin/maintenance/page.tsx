import { MaintenanceView, type MaintenanceSettings } from "@/components/admin/maintenance";
import { requireAdmin } from "@/lib/admin/guard";

export default async function Page() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_maintenance");
  return <MaintenanceView settings={error ? null : (data as MaintenanceSettings)} />;
}
