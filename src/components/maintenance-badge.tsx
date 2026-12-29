"use client";

import { useI18n } from "@/lib/i18n/provider";
import { useMaintenance } from "@/lib/maintenance/use-maintenance";

/** A small notice at the top right. It takes its own space, so it never covers a button. */
export function MaintenanceBadge() {
  const { t } = useI18n();
  const { enabled, message } = useMaintenance();
  if (!enabled) return null;
  return (
    <div className="flex justify-end px-3 pt-2">
      <aside role="status" className="max-w-xs rounded-xl border border-border bg-muted px-3 py-2 text-xs">
        <p className="flex items-center gap-2 font-semibold"><span aria-hidden className="size-2 shrink-0 rounded-full bg-warning" />{t("maint.title")}</p>
        {message && <p className="mt-1 max-h-24 overflow-y-auto whitespace-pre-line break-words text-muted-foreground" dir="auto">{message}</p>}
      </aside>
    </div>
  );
}
