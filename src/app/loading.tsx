"use client";

import { useI18n } from "@/lib/i18n/provider";
import { LogoMark } from "@/components/brand";

export default function Loading() {
  const { t } = useI18n();
  return (
    <div role="status" aria-busy="true" aria-label={t("common.loading")} className="grid min-h-dvh place-items-center">
      <LogoMark className="size-16 animate-pulse motion-reduce:animate-none" />
    </div>
  );
}
