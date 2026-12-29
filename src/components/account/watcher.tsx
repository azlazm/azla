"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isRestricted, type AccountStatus } from "@/lib/appeals/schema";
import { signOut } from "@/lib/auth/actions";
import { useI18n } from "@/lib/i18n/provider";
import { Button } from "@/components/ui/button";
import { statusText, statusTitle, StatusFacts } from "./details";
import { useAccountStatus } from "./use-status";

const seenKey = "azla-review-seen";
function wasSeen(since: string) {
  try { return localStorage.getItem(seenKey) === since; } catch { return false; }
}

function Notice({ status, onClose }: { status: AccountStatus; onClose: () => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const restricted = isRestricted(status.state);
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  return (
    // A restriction cannot be dismissed: Escape is refused, and a forced close reopens it.
    <dialog ref={ref} aria-labelledby="account-notice" onCancel={(e) => { if (restricted) e.preventDefault(); }}
      onClose={() => { if (restricted) ref.current?.showModal(); else onClose(); }}
      className="m-auto max-h-[90dvh] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-border bg-background p-6 text-foreground backdrop:bg-black/70">
      <div className="grid gap-4">
        <h2 id="account-notice" className="text-xl font-bold">{t(statusTitle[status.state])}</h2>
        <p className="text-sm">{t(statusText[status.state])}</p>
        <StatusFacts status={status} />
        {restricted ? (
          <div className="flex flex-wrap gap-2">
            {/* A full page load leaves any meeting or form behind. */}
            {status.state !== "deleted" && <Button type="button" onClick={() => window.location.assign("/suspended")}>{t("appeal.submit")}</Button>}
            <form action={signOut}><Button type="submit" variant="outline">{t("account.signOut")}</Button></form>
          </div>
        ) : <Button type="button" onClick={() => ref.current?.close()}>{t("acct.ok")}</Button>}
      </div>
    </dialog>
  );
}

function Watch() {
  const { status } = useAccountStatus(true);
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (!status || status.state === "active") return null;
  const since = status.since ?? "";
  if (status.state === "under_review" && (dismissed === since || wasSeen(since))) return null;
  return <Notice key={`${status.state}:${since}`} status={status} onClose={() => {
    try { localStorage.setItem(seenKey, since); } catch {}
    setDismissed(since);
  }} />;
}

/** Only on signed-in areas. The server rules do the blocking; this explains it at once. */
export function AccountWatcher() {
  const path = usePathname();
  return /^\/(app|m|i|premium)(\/|$)/.test(path) ? <Watch /> : null;
}
