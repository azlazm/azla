"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { Logo } from "./site-header";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const path = usePathname();
  const item = (href: string, label: string) => (
    <Link href={href} aria-current={path === href ? "page" : undefined}
      className={cn("rounded-lg px-3 py-2 text-sm hover:bg-muted", path === href && "bg-muted font-semibold")}>{label}</Link>
  );
  return (
    <div className="min-h-dvh md:flex">
      <aside className="flex flex-col gap-4 border-b border-border p-4 md:w-60 md:border-b-0 md:border-r">
        <Logo />
        <nav className="flex flex-wrap gap-1 md:flex-col">
          {item("/app", t("app.home"))}
          {[t("app.schedule"), t("app.history")].map((label) => (
            <span key={label} aria-disabled="true" className="rounded-lg px-3 py-2 text-sm text-muted-foreground">
              {label} <span className="text-[11px]">· {t("soon")}</span>
            </span>
          ))}
          {item("/app/settings", t("app.settings"))}
        </nav>
      </aside>
      <main className="flex-1 p-6 md:p-10">{children}</main>
    </div>
  );
}
