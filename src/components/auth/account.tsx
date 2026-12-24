"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { signOut, updateName, type FormState } from "@/lib/auth/actions";
import { useI18n } from "@/lib/i18n/provider";
import { createClient } from "@/lib/supabase/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FormMessage } from "./forms";

export type Profile = { id: string; display_name: string; avatar_url: string | null; personal_meeting_id: string };
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export function Account({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  const router = useRouter();
  const [state, action, pending] = useActionState(updateName, {});
  const [upload, setUpload] = useState<FormState>({});
  const [busy, setBusy] = useState(false);

  async function onAvatar(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!TYPES[file.type] || file.size > 2 * 1024 * 1024) return setUpload({ message: "account.badImage" });
    setBusy(true);
    const supabase = createClient();
    const bucket = supabase.storage.from("avatars");
    const path = `${profile.id}/${crypto.randomUUID()}.${TYPES[file.type]}`;
    const uploaded = await bucket.upload(path, file, { contentType: file.type });
    let failed = !!uploaded.error;
    if (!failed) {
      const url = bucket.getPublicUrl(path).data.publicUrl;
      failed = !!(await supabase.from("profiles").update({ avatar_url: url }).eq("id", profile.id)).error;
      const old = profile.avatar_url?.split("/avatars/")[1];
      if (!failed && old) await bucket.remove([old]);
    }
    setBusy(false);
    setUpload(failed ? { message: "auth.failed" } : { message: "account.saved", ok: true });
    router.refresh();
  }

  return (
    <section className="mt-10 grid max-w-md gap-5 border-t border-border pt-8">
      <h2 className="text-xl font-semibold">{t("account.title")}</h2>
      <div className="flex items-center gap-4">
        {profile.avatar_url
          ? <Image src={profile.avatar_url} alt="" width={64} height={64} unoptimized className="size-16 rounded-full object-cover" />
          : <span className="grid size-16 place-items-center rounded-full bg-foreground text-2xl text-background">{profile.display_name[0]?.toUpperCase()}</span>}
        <label className={buttonVariants({ variant: "outline" })}>
          {t(busy ? "auth.wait" : "account.photo")}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onAvatar} disabled={busy} className="sr-only" />
        </label>
      </div>
      <FormMessage state={upload} />
      <form action={action} className="grid gap-3">
        <Field label={t("auth.name")} name="displayName" defaultValue={profile.display_name} maxLength={60} required />
        <FormMessage state={state} />
        <Button type="submit" disabled={pending}>{t("account.save")}</Button>
      </form>
      <p className="text-sm">{t("account.pmi")}: <span className="font-mono">{profile.personal_meeting_id}</span></p>
      <div className="flex flex-wrap gap-3">
        <Link href="/reset-password" className={buttonVariants({ variant: "outline" })}>{t("auth.title.reset")}</Link>
        <form action={signOut}><Button type="submit" variant="ghost">{t("account.signOut")}</Button></form>
      </div>
    </section>
  );
}
