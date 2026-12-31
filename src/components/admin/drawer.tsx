"use client";

import { useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { Logo } from "@/components/site-header";
import { AdminNav, type AdminPath } from "./nav";

/**
 * The admin menu on phones: a panel from the start side (left, or right in Arabic). A modal dialog, so
 * the browser keeps the focus inside it, closes it with Escape and dims the page behind.
 */
export function AdminDrawer({ current }: { current: AdminPath }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => dialog.current?.close();

  // Turning the phone or widening the window shows the side menu, so the panel must not stay open unseen.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)");
    const onChange = () => { if (wide.matches) dialog.current?.close(); };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  return (
    <div className="md:hidden">
      <button type="button" aria-label={t("nav.menu")} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => { dialog.current?.showModal(); setOpen(true); }} className="grid size-10 place-items-center rounded-full hover:bg-muted">
        <Menu className="size-5" aria-hidden />
      </button>
      {/* A press that lands on the dialog itself is a press on the dimmed area around the panel. */}
      <dialog ref={dialog} aria-label={t("nav.menu")} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) close(); }}
        className="fixed inset-y-0 start-0 end-auto z-50 m-0 h-dvh max-h-none w-72 max-w-[80vw] border-e border-border bg-background p-0 text-foreground backdrop:bg-black/60">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-border p-3">
            <Logo />
            <button type="button" aria-label={t("pwa.close")} onClick={close} className="grid size-10 place-items-center rounded-full hover:bg-muted">
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <AdminNav current={current} onPick={close} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3" />
        </div>
      </dialog>
    </div>
  );
}
