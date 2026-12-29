"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { Download, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { installGuide, offerAllowed } from "@/lib/pwa/logic";
import { useInstall } from "@/lib/pwa/store";
import { Button } from "@/components/ui/button";

const key = "azla-install-dismissed";
const noop = () => () => {};

/** The install action, or written steps where the browser has no dialog of its own. */
function InstallButton() {
  const { t } = useI18n();
  const { state, prompt } = useInstall();
  const dialog = useRef<HTMLDialogElement>(null);
  const guide = useSyncExternalStore(noop, () => installGuide(navigator.userAgent, navigator.maxTouchPoints), () => "other" as const);
  return (
    <>
      <Button type="button" onClick={async () => { if (state !== "ready" || !(await prompt())) dialog.current?.showModal(); }}>
        <Download className="size-4" aria-hidden />{t("pwa.install")}
      </Button>
      <dialog ref={dialog} aria-labelledby="install-title"
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-6 text-start text-foreground backdrop:bg-black/70">
        <h2 id="install-title" className="text-lg font-bold">{t("pwa.install")}</h2>
        <p className="mt-3 text-sm">{t(`pwa.steps.${guide}`)}</p>
        <form method="dialog" className="mt-5"><Button type="submit" variant="outline">{t("pwa.close")}</Button></form>
      </dialog>
    </>
  );
}

/** Always available where someone went looking for it: landing page and settings. */
export function InstallCard() {
  const { t } = useI18n();
  const { state } = useInstall();
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-6">
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="font-semibold">{t("pwa.title")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t(state === "installed" ? "pwa.installed" : "pwa.body")}</p>
      </div>
      {state !== "installed" && state !== "unknown" && <InstallButton />}
    </div>
  );
}

/** The one unasked-for offer, on the dashboard: only when the browser says it can install, and not again for a month. */
export function InstallBanner() {
  const { t } = useI18n();
  const { state } = useInstall();
  const [closed, setClosed] = useState(false);
  const allowed = useSyncExternalStore(noop, () => {
    try { return offerAllowed(localStorage.getItem(key), Date.now()); } catch { return true; }
  }, () => false);
  if (state !== "ready" || closed || !allowed) return null;
  function dismiss() {
    try { localStorage.setItem(key, String(Date.now())); } catch {}
    setClosed(true);
  }
  return (
    <aside className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-primary-soft p-4">
      <p className="min-w-0 flex-1 basis-56 text-sm">{t("pwa.body")}</p>
      <InstallButton />
      <Button type="button" variant="ghost" size="icon" aria-label={t("pwa.close")} onClick={dismiss}><X className="size-4" aria-hidden /></Button>
    </aside>
  );
}
