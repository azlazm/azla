"use client";

import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { addBackground, listBackgrounds, removeBackground } from "@/lib/backgrounds/client";
import { imageTypes, type Background } from "@/lib/backgrounds/types";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import type { useBackground } from "./use-background";

export function BackgroundPanel({ background, open }: { background: ReturnType<typeof useBackground>; open: boolean }) {
  const { t } = useI18n();
  const { choice, choose, saved, failed, busy } = background;
  const [items, setItems] = useState<Background[] | null>(null);
  const [error, setError] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(() => listBackgrounds().then((list) => { setItems(list); return list; }).catch(() => { setError(true); return []; }), []);

  // Reapply the last choice once, then the list is there when the panel is opened.
  useEffect(() => {
    const id = saved();
    if (id === "none") return;
    if (id === "blur") Promise.resolve().then(() => choose({ id }));
    else load().then((list) => { const found = list.find((b) => b.id === id); if (found) choose({ id, url: found.url }); });
  }, [saved, choose, load]);
  useEffect(() => { if (open) load(); }, [open, load]);

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(false);
    try { await addBackground(file, { library: false }); await load(); } catch { setError(true); } finally { setUploading(false); }
  }
  async function remove(item: Background) {
    try {
      await removeBackground(item);
      if (choice.id === item.id) choose({ id: "none" });
      await load();
    } catch { setError(true); }
  }

  const tile = (selected: boolean) => `rounded-xl border-2 ${selected ? "border-foreground" : "border-border"}`;
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2">
        {["none", "blur"].map((id) => (
          <button key={id} type="button" aria-pressed={choice.id === id} onClick={() => choose({ id })} className={`h-20 text-sm ${tile(choice.id === id)}`}>
            {t(id === "none" ? "background.none" : "background.blur")}
          </button>
        ))}
        {items?.map((b) => (
          <div key={b.id} className="grid content-start gap-1">
            <button type="button" aria-pressed={choice.id === b.id} onClick={() => choose({ id: b.id, url: b.url })} className={`overflow-hidden ${tile(choice.id === b.id)}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={b.url} alt={b.name} loading="lazy" className="aspect-video w-full object-cover" />
            </button>
            <p className="truncate text-xs">{b.name}{b.category && ` · ${b.category}`}</p>
            {b.owner_id && <ConfirmButton variant="ghost" label={t("background.remove")} title={t("background.removeTitle")} body={b.name}
              confirm={t("background.remove")} cancel={t("dialog.cancel")} action={() => remove(b)} />}
          </div>
        ))}
      </div>
      <p role="status" className="text-sm text-muted-foreground">{busy || uploading ? t("auth.wait") : t("background.hint")}</p>
      {(failed || error) && <p role="alert" className="text-sm text-red-500">{t(failed ? "background.unsupported" : "background.failed")}</p>}
      <label className="block">
        <Button type="button" variant="outline" className="w-full" disabled={uploading} onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement).click()}>{t("background.upload")}</Button>
        <input type="file" accept={imageTypes.join(",")} onChange={upload} className="hidden" />
      </label>
    </div>
  );
}
