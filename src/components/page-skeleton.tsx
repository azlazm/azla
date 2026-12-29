"use client";

import { useI18n } from "@/lib/i18n/provider";
/** Shown the moment a menu is clicked, while the server prepares the page. It holds no data. */
export function PageSkeleton() {
  const { t } = useI18n();
  return (
    <div data-loading="" role="status" aria-busy="true" aria-label={t("common.loading")} className="grid max-w-3xl animate-pulse gap-4 motion-reduce:animate-none">
      <div className="h-9 w-48 rounded-lg bg-muted" />
      <div className="h-24 rounded-2xl bg-muted" />
      <div className="h-24 rounded-2xl bg-muted" />
    </div>
  );
}
