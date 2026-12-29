import { BackgroundAdmin } from "@/components/backgrounds/admin";
import { AdminShell } from "@/components/admin/shell";
import { requireAdmin } from "@/lib/admin/guard";

export default async function Page() {
  await requireAdmin();
  return <AdminShell current="backgrounds"><BackgroundAdmin /></AdminShell>;
}
