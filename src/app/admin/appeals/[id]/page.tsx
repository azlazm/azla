import { notFound } from "next/navigation";
import { AppealDetail, type AdminAppeal } from "@/components/admin/appeals";
import { requireAdmin } from "@/lib/admin/guard";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, userId, role } = await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const { data, error } = await supabase.rpc("admin_appeals", { p_id: id });
  const appeal = (data as { rows: AdminAppeal[] } | null)?.rows[0];
  if (error || !appeal) notFound();
  // Signed with the administrator's own session, so the storage rules apply. Valid for five minutes.
  const evidence = appeal.attachment_path
    ? (await supabase.storage.from("appeal-attachments").createSignedUrl(appeal.attachment_path, 300)).data?.signedUrl ?? null
    : null;
  return <AppealDetail appeal={appeal} evidence={evidence} canDecide={appeal.user_id !== userId && (!appeal.super_only || role === "super_admin")} />;
}
