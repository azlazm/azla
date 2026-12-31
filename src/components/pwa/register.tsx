"use client";

import { useEffect, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import "@/lib/pwa/store";
import { UpdateNotice } from "./update";

function watch(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => { window.removeEventListener("online", notify); window.removeEventListener("offline", notify); };
}

/** Registers the service worker and says plainly when there is no connection. */
export function Pwa() {
  const { t } = useI18n();
  const online = useSyncExternalStore(watch, () => navigator.onLine, () => true);
  useEffect(() => {
    // Not during development, where a cached script would hide fresh edits.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);
  return (
    <>
      <UpdateNotice />
      {!online && (
        <p role="status" className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md items-center gap-2 rounded-xl border border-warning bg-surface p-3 text-sm shadow-card">
          <WifiOff className="size-4 shrink-0 text-warning" aria-hidden />{t("pwa.offline")}
        </p>
      )}
    </>
  );
}
