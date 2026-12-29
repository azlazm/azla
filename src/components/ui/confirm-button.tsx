"use client";

import { useId, useRef, useTransition } from "react";
import { Button } from "@/components/ui/button";

/** A button that asks first, in a modal dialog. Escape and Cancel change nothing. */
export function ConfirmButton({ label, title, body, confirm, cancel, variant = "outline", action }:
  { label: string; title: string; body: string; confirm: string; cancel: string; variant?: "outline" | "ghost"; action: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const id = useId();
  function run() {
    start(async () => {
      await action();
      dialog.current?.close();
    });
  }
  return (
    <>
      <Button type="button" variant={variant} onClick={() => dialog.current?.showModal()}>{label}</Button>
      <dialog ref={dialog} aria-labelledby={`${id}t`} aria-describedby={`${id}b`} onCancel={(e) => { if (pending) e.preventDefault(); }}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-border bg-background p-6 text-foreground backdrop:bg-black/60">
        <h2 id={`${id}t`} className="text-lg font-semibold">{title}</h2>
        <p id={`${id}b`} className="mt-2 text-sm text-muted-foreground">{body}</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={pending} autoFocus onClick={() => dialog.current?.close()}>{cancel}</Button>
          <Button type="button" disabled={pending} aria-busy={pending} onClick={run}>
            {pending && <span aria-hidden className="size-3 animate-spin rounded-full border-2 border-current border-t-transparent" />}
            {confirm}
          </Button>
        </div>
      </dialog>
    </>
  );
}
