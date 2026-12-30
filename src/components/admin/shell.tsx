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

type AdminPath = "dashboard" | "users" | "meetings" | "reports" | "appeals" | "announcements" | "premium" | "backgrounds" | "audit-logs" | "maintenance" | "video";

export function AdminShell({ current, children }: { current: AdminPath; children: React.ReactNode }) {
  const { t } = useI18n();
  const link = (path: AdminPath, label: MessageKey) => (
    <Link href={`/admin/${path}`} aria-current={current === path ? "page" : undefined} className={buttonVariants({ variant: current === path ? "default" : "ghost" })}>{t(label)}</Link>
  );
  return (
    <main className="mx-auto grid max-w-6xl gap-8 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Logo />
        <div className="flex flex-wrap items-center gap-2">
          <NotificationProvider><NotificationBell header /></NotificationProvider>
          <LanguageSwitcher /><ThemeSwitcher />
          <form action={adminSignOut}><Button type="submit" variant="outline">{t("account.signOut")}</Button></form>
        </div>
      </header>
      <nav className="flex flex-wrap items-center gap-2">
        {link("dashboard", "admin.dashboard")}
        {link("users", "admin.users")}
        {link("meetings", "admin.meetings")}
        {link("reports", "admin.reports")}
        {link("appeals", "appeal.title")}
        {link("announcements", "admin.announcements")}
        {link("premium", "admin.premium")}
        {link("backgrounds", "background.title")}
        {link("audit-logs", "admin.audit")}
        {link("maintenance", "maint.nav")}
        {link("video", "video.nav")}
      </nav>
      {children}
    </main>
  );
}
