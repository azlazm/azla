import { BackgroundAdmin } from "@/components/backgrounds/admin";
import { requireAdmin } from "@/lib/admin/guard";

export default async function Page() {
  await requireAdmin();
  return <BackgroundAdmin />;
}
