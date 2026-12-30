"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, Wrench } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { describeNotification, safeLink, type Notification } from "@/lib/notifications/describe";
import { LocalTime } from "@/components/meetings/common";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useNotifications } from "./provider";

function Item({ n, onOpen }: { n: Notification; onOpen?: () => void }) {
  const { t, locale } = useI18n();
  const { markRead } = useNotifications();
  const router = useRouter();
  const { title, body } = describeNotification(n, t, locale);
  const link = safeLink(n.link);
  return (
    <li className={cn("flex items-start gap-2 p-3", !n.read_at && "bg-muted")}>
      <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-blue-500")} />
      <button type="button" className="min-w-0 flex-1 text-start" onClick={() => { markRead(n.id); if (link) { onOpen?.(); router.push(link); } }}>
        <span className={cn("block break-words text-sm", !n.read_at && "font-semibold")}>
          {n.kind === "maintenance" && <Wrench aria-hidden className="me-1.5 inline size-4 align-text-bottom text-warning" />}{title}{!n.read_at && <span className="sr-only"> ({t("notify.unread")})</span>}</span>
        {body && <span className="block whitespace-pre-line break-words text-sm text-muted-foreground">{body}</span>}
        <span className="block text-xs text-muted-foreground"><LocalTime value={n.created_at} /></span>
      </button>
      {!n.read_at && <button type="button" className="shrink-0 text-xs underline underline-offset-4" onClick={() => markRead(n.id)}>{t("notify.markRead")}</button>}
    </li>
  );
}

function List({ items, onOpen }: { items: Notification[]; onOpen?: () => void }) {
  const { t } = useI18n();
  const { status, retry } = useNotifications();
  if (status === "loading") return <div role="status" aria-label={t("common.loading")} className="grid animate-pulse gap-2 p-3"><span className="h-10 rounded-lg bg-muted" /><span className="h-10 rounded-lg bg-muted" /></div>;
  if (status === "error") return <div role="alert" className="grid justify-items-center gap-2 p-4 text-sm"><p className="text-red-500">{t("notify.error")}</p><Button type="button" variant="outline" onClick={retry}>{t("common.retry")}</Button></div>;
  if (!items.length) return <p className="p-6 text-center text-sm text-muted-foreground">{t("notify.empty")}</p>;
  return <ul className="divide-y divide-border">{items.map((n) => <Item key={n.id} n={n} onOpen={onOpen} />)}</ul>;
}

/** `header` is for a bell at the far end of a top bar, so the list opens inwards. */
export function NotificationBell({ header = false }: { header?: boolean }) {
  const { t } = useI18n();
  const { items, unread, markAll } = useNotifications();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  const label = unread ? `${t("notify.title")} (${unread} ${t("notify.unread")})` : t("notify.title");
  return (
    <div ref={box} className="relative">
      <button type="button" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)} className="relative grid size-11 place-items-center rounded-full hover:bg-muted">
        <Bell className="size-5" aria-hidden />
        {unread > 0 && <span aria-hidden className="absolute end-0 top-0 min-w-5 rounded-full bg-red-600 px-1 text-xs font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div className={cn("z-30 overflow-hidden rounded-2xl border border-border bg-background shadow-xl",
          header ? "fixed inset-x-4 top-20 md:absolute md:inset-x-auto md:end-0 md:top-12 md:w-[22rem]"
            : "absolute end-0 top-12 w-[min(22rem,calc(100vw-2rem))] md:end-auto md:start-0")}>
          <div className="flex items-center justify-between gap-2 border-b border-border p-3">
            <h2 className="font-semibold">{t("notify.title")}</h2>
            {unread > 0 && <button type="button" className="text-xs underline underline-offset-4" onClick={markAll}>{t("notify.markAll")}</button>}
          </div>
          <div className="max-h-[60dvh] overflow-y-auto"><List items={items.slice(0, 8)} onOpen={() => setOpen(false)} /></div>
          <Link href="/app#notifications" className="block border-t border-border p-3 text-center text-sm underline underline-offset-4" onClick={() => setOpen(false)}>{t("notify.viewAll")}</Link>
        </div>
      )}
    </div>
  );
}

export function NotificationCenter() {
  const { t } = useI18n();
  const { items, unread, total, status, markAll, loadMore } = useNotifications();
  return (
    <section id="notifications" className="scroll-mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("notify.title")}</h2>
        {unread > 0 && <Button type="button" variant="ghost" onClick={markAll}>{t("notify.markAll")}</Button>}
      </div>
      <div className="mt-3 overflow-hidden rounded-2xl border border-border"><List items={items} /></div>
      {status === "ready" && items.length < total && <Button type="button" variant="outline" className="mt-3" onClick={loadMore}>{t("notify.more")}</Button>}
    </section>
  );
}
