"use client";

import { startTransition, useActionState, useState } from "react";
import { saveMaintenance } from "@/lib/admin/maintenance";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { FormMessage } from "@/components/auth/forms";
import { Button } from "@/components/ui/button";
import { AdminShell } from "./shell";

export type MaintenanceSettings = { enabled: boolean; message: string; updated_at: string; live: number };

export function MaintenanceView({ settings }: { settings: MaintenanceSettings | null }) {
  return (
    <AdminShell current="maintenance">
      {settings ? <Form settings={settings} /> : <Failed />}
    </AdminShell>
  );
}

function Failed() {
  const { t } = useI18n();
  return <p role="alert" className="text-red-500">{t("auth.failed")}</p>;
}

function Form({ settings }: { settings: MaintenanceSettings }) {
  const { t, locale } = useI18n();
  const [state, run, pending] = useActionState(saveMaintenance, {});
  const [enabled, setEnabled] = useState(settings.enabled);
  const [disconnect, setDisconnect] = useState(!settings.enabled);
  return (
    <form className="grid w-full max-w-xl gap-4 rounded-2xl border border-border p-4 text-sm" onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      const risky = enabled !== settings.enabled || (enabled && disconnect);
      if (!risky || window.confirm(t(enabled ? "maint.confirmOn" : "maint.confirmOff"))) startTransition(() => run(data));
    }}>
      <h1 className="text-lg font-semibold">{t("maint.nav")}</h1>
      <p>{t("maint.status")}: <strong className={settings.enabled ? "text-warning" : "text-success"}>{t(settings.enabled ? "maint.under" : "maint.operational")}</strong></p>
      <input type="hidden" name="enabled" value={enabled ? "on" : "off"} />
      <div className="flex items-center justify-between gap-3">
        <span id="maint-toggle" className="font-medium">{t("maint.toggle")}</span>
        <button type="button" role="switch" aria-checked={enabled} aria-labelledby="maint-toggle" onClick={() => setEnabled(!enabled)}
          className={cn("flex h-8 w-14 shrink-0 items-center rounded-full border border-border p-1 transition", enabled ? "justify-end bg-foreground" : "justify-start bg-muted")}>
          <span className={cn("size-6 rounded-full", enabled ? "bg-background" : "bg-foreground")} />
        </button>
      </div>
      <label className="grid gap-1">{t("maint.message")}
        <textarea name="message" rows={4} maxLength={500} defaultValue={settings.message} dir="auto" className="w-full rounded-xl border border-border bg-background px-3 py-2" />
        <span className="text-xs text-muted-foreground">{t("maint.messageHint")}</span>
      </label>
      {enabled && (
        <label className="flex min-h-11 items-start gap-3">
          <input type="checkbox" name="disconnect" className="mt-0.5 size-5 shrink-0" checked={disconnect} onChange={(e) => setDisconnect(e.target.checked)} />
          <span>{t("maint.disconnect")} ({settings.live.toLocaleString(locale)})<span className="block text-xs text-muted-foreground">{t("maint.disconnectHint")}</span></span>
        </label>
      )}
      <Button type="submit" disabled={pending}>{t(pending ? "auth.wait" : "maint.save")}</Button>
      <FormMessage state={state} />
    </form>
  );
}
