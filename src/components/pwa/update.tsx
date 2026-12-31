"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { RefreshCw } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { BUILD_ID, isNewer, meetingActive, watchMeeting } from "@/lib/pwa/update";
import { Button } from "@/components/ui/button";

const EVERY = 10 * 60 * 1000;

/**
 * Tells an open website or installed app that a newer version is live. It never reloads by itself, so
 * nothing typed is lost, and it stays hidden during a call.
 */
export function UpdateNotice() {
  const { t } = useI18n();
  const inMeeting = useSyncExternalStore(watchMeeting, meetingActive, () => false);
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    let stopped = false;
    const check = async () => {
      if (document.hidden || !navigator.onLine) return;
      try {
        void navigator.serviceWorker?.getRegistration().then((worker) => worker?.update()).catch(() => {});
        const response = await fetch("/api/version", { cache: "no-store" });
        const body = response.ok ? ((await response.json()) as { version?: unknown }) : null;
        if (!stopped && isNewer(body?.version, BUILD_ID)) setAvailable(true);
      } catch {
        // No connection: ask again later.
      }
    };
    void check();
    const timer = setInterval(check, EVERY);
    // An installed app is often only brought back to the front, not reopened.
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, []);
  if (!available || inMeeting) return null;
  return (
    <div role="status" className="fixed inset-x-3 top-3 z-50 mx-auto flex max-w-md flex-wrap items-center gap-3 rounded-xl border border-border bg-background p-3 text-sm shadow-card">
      <RefreshCw className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{t("update.ready")}</span>
      <Button type="button" onClick={() => window.location.reload()}>{t("update.now")}</Button>
    </div>
  );
}
