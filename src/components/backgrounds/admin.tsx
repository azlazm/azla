"use client";

import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { addBackground, editBackground, listBackgrounds, removeBackground } from "@/lib/backgrounds/client";
import { imageTypes, type Background } from "@/lib/backgrounds/types";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";

const field = "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm";

export function BackgroundAdmin() {
  const { t } = useI18n();
  const [items, setItems] = useState<Background[] | null>(null);
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(() => listBackgrounds()
    .then((list) => setItems(list.filter((b) => !b.owner_id).sort((a, b) => a.category.localeCompare(b.category))))
    .catch(() => setError(true)), []);
  useEffect(() => { load(); }, [load]);

  async function run(job: () => Promise<unknown>) {
    setBusy(true);
    setError(false);
    try { await job(); } catch { setError(true); }
    await load();
    setBusy(false);
  }
  function save(event: React.FormEvent<HTMLFormElement>, item: Background) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    run(() => editBackground(item.id, { name: String(data.get("name")).trim().slice(0, 60), category: String(data.get("category")).trim().slice(0, 40) }));
  }

  return (
    <section className="grid gap-4">
      <h1 className="text-2xl font-bold">{t("background.title")}</h1>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">{t("background.category")}<input className={field} maxLength={40} value={category} onChange={(e) => setCategory(e.target.value)} /></label>
        <label className="grid gap-1 text-sm">{t("background.upload")}
          <input type="file" accept={imageTypes.join(",")} disabled={busy} onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) run(() => addBackground(file, { library: true, category }));
          }} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-red-500">{t("background.failed")}</p>}
      {items && !items.length && <p className="text-muted-foreground">{t("background.empty")}</p>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items?.map((b) => (
          <li key={`${b.id}${b.name}${b.category}`} className="grid content-start gap-2 rounded-2xl border border-border p-3">
            <a href={b.url} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={b.url} alt={b.name} loading="lazy" className="aspect-video w-full rounded-lg object-cover" />
            </a>
            <form onSubmit={(e) => save(e, b)} className="grid gap-2">
              <input name="name" aria-label={t("background.name")} className={field} defaultValue={b.name} maxLength={60} required />
              <input name="category" aria-label={t("background.category")} placeholder={t("background.category")} className={field} defaultValue={b.category} maxLength={40} />
              <Button type="submit" variant="outline" disabled={busy}>{t("background.save")}</Button>
            </form>
            <Button type="button" variant={b.published ? "outline" : "default"} disabled={busy} onClick={() => run(() => editBackground(b.id, { published: !b.published }))}>
              {t(b.published ? "background.unpublish" : "background.publish")}
            </Button>
            <ConfirmButton variant="ghost" label={t("background.remove")} title={t("background.removeTitle")} body={b.name}
              confirm={t("background.remove")} cancel={t("dialog.cancel")} action={() => run(() => removeBackground(b))} />
          </li>
        ))}
      </ul>
    </section>
  );
}
