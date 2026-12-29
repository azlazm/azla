"use client";

import Link, { useLinkStatus } from "next/link";
import { CalendarPlus, Crown, History, Home, Settings, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { record, recordPaint } from "@/lib/perf";
import { cn } from "@/lib/utils";
import { LanguageSync } from "./language-sync";
import { NotificationBell } from "./notifications/center";
import { NotificationProvider } from "./notifications/provider";
import { Logo } from "./site-header";

// Outside the component: moving between /app and /premium re-creates the sidebar.
let clicked: { href: string; at: number } | null = null;
const startClock = (href: string, at: number) => { clicked = { href, at }; };
const stopClock = () => { clicked = null; };

function Pending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={cn("size-3 shrink-0 rounded-full border-2 border-foreground border-t-transparent", pending ? "animate-spin" : "invisible")} />;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const path = usePathname();
  // The clicked item lights up at once, before the next page has arrived.
  const [choice, setChoice] = useState<{ href: string; from: string } | null>(null);
  const current = choice && choice.from === path ? choice.href : path;

  // Measures click to real content, not just to the skeleton.
  useEffect(() => {
    if (!clicked || clicked.href !== path) return;
    const { at } = clicked;
    let frame = 0;
    const check = () => {
      if (document.querySelector("main [data-loading]")) frame = requestAnimationFrame(check);
      else { record("nav", performance.now() - at); stopClock(); }
    };
    frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [path]);

  const item = (href: string, label: string, Icon: LucideIcon) => (
    <Link href={href} prefetch aria-current={current === href ? "page" : undefined}
      onClick={(e) => {
        if (href === path || e.metaKey || e.ctrlKey || e.shiftKey) return;
        startClock(href, e.timeStamp);
        setChoice({ href, from: path });
        recordPaint();
      }}
      className={cn("flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 text-sm hover:bg-muted active:bg-muted", current === href && "bg-muted font-semibold")}>
      <span className="flex items-center gap-2"><Icon className="size-4" aria-hidden />{label}</span><Pending />
    </Link>
  );
  return (
    <NotificationProvider>
    <div className="min-h-dvh md:flex">
      <aside className="flex flex-col gap-4 border-b border-border p-4 md:w-60 md:border-b-0 md:border-e">
        <div className="flex items-center justify-between gap-2"><Logo /><NotificationBell /></div>
        <LanguageSync />
        <nav className="grid grid-cols-2 gap-1 sm:flex sm:flex-wrap md:flex-col">
          {item("/app", t("app.home"), Home)}
          {item("/app/schedule", t("app.schedule"), CalendarPlus)}
          {item("/app/history", t("app.history"), History)}
          {item("/premium", t("admin.premium"), Crown)}
          {item("/app/settings", t("app.settings"), Settings)}
        </nav>
      </aside>
      <main className="min-w-0 flex-1 p-6 md:p-10">{children}</main>
    </div>
    </NotificationProvider>
  );
}
