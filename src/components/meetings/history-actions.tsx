"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { clearHistory, deleteMeeting, resetMeetingCode } from "@/lib/meetings/history";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { CopyButton } from "./common";

export type Notice = { error?: boolean; text: string; code?: string };

/** Lives above the lists, so the message survives when the row it came from disappears. */
export function NoticeBar({ notice, siteUrl, onClose }: { notice: Notice | null; siteUrl?: string; onClose: () => void }) {
  const { t } = useI18n();
  if (!notice) return null;
  return (
    <div role={notice.error ? "alert" : "status"} className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-xl flex-wrap items-center gap-3 rounded-2xl border border-foreground bg-background p-4 text-sm shadow-lg">
      <p className="min-w-0 flex-1">{notice.text}{notice.code && <> <strong className="font-mono">{notice.code}</strong></>}</p>
      {notice.code && (
        <>
          <CopyButton text={notice.code} label={t("code.copy")} />
          <CopyButton text={`${siteUrl}/m/${notice.code}`} label={t("code.copyInvite")} />
        </>
      )}
      <Button type="button" variant="ghost" onClick={onClose}>{t("dialog.close")}</Button>
    </div>
  );
}

export function useNotice() {
  return useState<Notice | null>(null);
}

export function ClearButton({ meeting, notify }: { meeting: string | null; notify: (n: Notice) => void }) {
  const { t } = useI18n();
  async function run() {
    const ok = await clearHistory(meeting).catch(() => false);
    notify(ok ? { text: t("history.cleared") } : { error: true, text: t("history.failed") });
  }
  return (
    <ConfirmButton variant="ghost" label={t(meeting ? "history.clear" : "history.clearAll")}
      title={t(meeting ? "history.clearTitle" : "history.clearAllTitle")} body={t("history.clearBody")}
      confirm={t(meeting ? "history.clear" : "history.clearAll")} cancel={t("dialog.cancel")} action={run} />
  );
}

export function ResetCodeButton({ code, notify }: { code: string; notify: (n: Notice) => void }) {
  const { t } = useI18n();
  async function run() {
    const result = await resetMeetingCode(code).catch(() => ({ error: "auth.failed" as const }));
    notify("code" in result ? { text: t("code.done"), code: result.code } : { error: true, text: t(result.error) });
  }
  return (
    <ConfirmButton label={t("code.reset")} title={t("code.resetTitle")} body={t("code.resetBody")}
      confirm={t("code.confirm")} cancel={t("dialog.cancel")} action={run} />
  );
}

export function DeleteButton({ meeting, notify, onDeleted }: { meeting: string; notify?: (n: Notice) => void; onDeleted?: () => void }) {
  const { t } = useI18n();
  async function run() {
    const ok = await deleteMeeting(meeting).catch(() => false);
    notify?.(ok ? { text: t("delete.done") } : { error: true, text: t("delete.failed") });
    if (ok) onDeleted?.();
  }
  return (
    <ConfirmButton label={t("delete.button")} title={t("delete.title")} body={t("delete.body")}
      confirm={t("delete.button")} cancel={t("dialog.cancel")} action={run} />
  );
}
