"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { submitAppeal } from "@/lib/appeals/actions";
import { appealFileTypes, appealLimits, validAttachment, type AccountStatus } from "@/lib/appeals/schema";
import { useI18n } from "@/lib/i18n/provider";
import { createClient } from "@/lib/supabase/client";
import { FormMessage } from "@/components/auth/forms";
import { LocalTime } from "@/components/meetings/common";
import { Button } from "@/components/ui/button";
import { statusTitle } from "./details";

const control = "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 font-normal";

export function AppealForm({ status, userId, onSent }: { status: AccountStatus; userId: string; onSent: () => void }) {
  const { t } = useI18n();
  const [state, run, pending] = useActionState(submitAppeal, {});
  const [fileError, setFileError] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [now] = useState(() => new Date().toISOString());
  useEffect(() => { if (state.ok) onSent(); }, [state, onSent]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const file = data.get("file");
    data.delete("file");
    data.set("attachment", "");
    setFileError(false);
    if (file instanceof File && file.size > 0) {
      if (!validAttachment(file)) return setFileError(true);
      setUploading(true);
      const path = `${userId}/${crypto.randomUUID()}.${appealFileTypes[file.type]}`;
      const { error } = await createClient().storage.from("appeal-attachments").upload(path, file, { contentType: file.type });
      setUploading(false);
      if (error) return setFileError(true);
      data.set("attachment", path);
    }
    startTransition(() => run(data));
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-border p-4 text-sm font-medium">
      <h2 className="text-lg font-semibold">{t("appeal.submit")}</h2>
      <p className="font-normal text-muted-foreground">{t("users.state")}: {t(statusTitle[status.state])} · {t("appeal.date")}: <LocalTime value={now} /></p>
      <label className="grid gap-1">{t("appeal.subject")}
        <input name="subject" required minLength={appealLimits.subjectMin} maxLength={appealLimits.subjectMax} className={control} />
      </label>
      <label className="grid gap-1">{t("appeal.message")}
        <textarea name="message" required rows={6} minLength={appealLimits.messageMin} maxLength={appealLimits.messageMax} className={control} />
      </label>
      <label className="grid gap-1">{t("appeal.attachment")}
        <input type="file" name="file" accept={Object.keys(appealFileTypes).join(",")} className={control} />
        <span className="font-normal text-muted-foreground">{t("appeal.fileHint")}</span>
      </label>
      {fileError && <p role="alert" className="text-red-600 dark:text-red-400">{t("appeal.badFile")}</p>}
      <FormMessage state={state} />
      <Button type="submit" disabled={pending || uploading}>{t(pending || uploading ? "auth.wait" : "appeal.submit")}</Button>
    </form>
  );
}
