import { notFound } from "next/navigation";
import { z } from "zod";
import { UserView } from "@/components/admin/users";
import { requireAdmin } from "@/lib/admin/guard";
import type { UserDetail } from "@/lib/admin/types";
import type { PremiumStatus } from "@/lib/premium/types";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, userId, role } = await requireAdmin();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const [{ data, error }, premium] = await Promise.all([supabase.rpc("admin_user", { p_user: id.data }), supabase.rpc("admin_premium", { p_user: id.data })]);
  if (error) throw new Error("Could not load the account");
  if (!data) notFound();
  return <UserView user={data as UserDetail} self={id.data === userId} superAdmin={role === "super_admin"} premium={(premium.data as PremiumStatus | null) ?? null} />;
}
