"use client";

import Link from "next/link";
import { adminSignOut } from "@/lib/admin/actions";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/preferences";
import { Logo } from "@/components/site-header";
import { NotificationBell } from "@/components/notifications/center";
import { NotificationProvider } from "@/components/notifications/provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AdminDrawer } from "./drawer";
import { AdminTabs } from "./tabs";

const pages = [
  ["dashboard", "admin.dashboard"], ["users", "admin.users"], ["meetings", "admin.meetings"], ["reports", "admin.reports"],
  ["appeals", "appeal.title"], ["announcements", "admin.announcements"], ["premium", "admin.premium"], ["backgrounds", "background.title"],
  ["audit-logs", "admin.audit"], ["maintenance", "maint.nav"], ["video", "video.nav"],
] as const satisfies readonly (readonly [string, MessageKey])[];

type AdminPath = (typeof pages)[number][0];

export function AdminShell({ current, children }: { current: AdminPath; children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <main data-admin className="mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,1fr)] gap-6 p-3 sm:gap-8 sm:p-6">
      <header className="flex w-full max-w-full flex-wrap items-center justify-between gap-1.5 md:gap-3">
        <div className="flex items-center gap-1 md:gap-0">
          <AdminDrawer current={current} pages={pages} />
          <Logo compact />
        </div>
        <div className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5 md:gap-2">
          <NotificationProvider><NotificationBell header /></NotificationProvider>
          <LanguageSwitcher compact /><ThemeSwitcher />
          <form action={adminSignOut}><Button type="submit" variant="outline" className="max-md:px-2.5 max-md:text-xs">{t("account.signOut")}</Button></form>
        </div>
      </header>
      <div className="hidden min-w-0 md:block">
        <AdminTabs current={current}>
          {pages.map(([path, label]) => (
            <Link key={path} href={`/admin/${path}`} aria-current={current === path ? "page" : undefined}
              className={cn(buttonVariants({ variant: current === path ? "default" : "ghost" }), "h-auto shrink-0 whitespace-nowrap px-4 py-2 lg:px-3")}>{t(label)}</Link>
          ))}
        </AdminTabs>
      </div>
      {children}
    </main>
  );
}
