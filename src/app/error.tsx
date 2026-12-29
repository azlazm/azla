"use client";

import { useI18n } from "@/lib/i18n/provider";
import { Button } from "@/components/ui/button";

/** Shown when a page cannot be loaded. Details stay in the server log. */
export default function ErrorPage({ reset }: { reset: () => void }) {
  const { t } = useI18n();
  return (
    <main role="alert" className="grid min-h-dvh place-content-center justify-items-center gap-4 p-6 text-center">
      <p>{t("common.error")}</p>
      <Button type="button" onClick={reset}>{t("common.retry")}</Button>
    </main>
  );
}
