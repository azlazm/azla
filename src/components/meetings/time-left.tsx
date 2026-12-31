"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { useRoomRefresh } from "@/lib/meetings/refresh";
import { cn } from "@/lib/utils";

const WARN_SECONDS = 5 * 60;

/** Counts down a free meeting. The server decides the end; at zero this only asks it to look. */
export function TimeLeft({ seconds, crowded }: { seconds: number; crowded: boolean }) {
  const { t } = useI18n();
  const refresh = useRoomRefresh();
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const end = Date.now() + seconds * 1000;
    let overdue = 0;
    const timer = setInterval(() => {
      const rest = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(rest);
      if (rest === 0 && overdue++ % 3 === 0) void refresh();
    }, 1000);
    return () => clearInterval(timer);
  }, [seconds, refresh]);
  const clock = [Math.floor(left / 60), left % 60].map((n) => String(n).padStart(2, "0")).join(":");
  const warn = left <= WARN_SECONDS;
  return (
    <div className={cn("shrink-0 border-b border-border px-3 py-1 text-center text-xs", warn ? "font-semibold text-danger" : "text-muted-foreground")}>
      <span>{t("limit.left")} <span className="tabular-nums" dir="ltr">{clock}</span></span>
      {crowded && <span className="block">{t("limit.crowded")}</span>}
      {/* Announced once when the warning appears, not every second. */}
      <span role="status" className="block">{warn ? t("limit.warning") : ""}</span>
    </div>
  );
}
