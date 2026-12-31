"use client";

import { usePathname } from "next/navigation";
import { adminSignOut } from "@/lib/admin/actions";
import { useI18n } from "@/lib/i18n/provider";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/preferences";
import { Logo } from "@/components/site-header";
import { NotificationBell } from "@/components/notifications/center";
import { NotificationProvider } from "@/components/notifications/provider";
import { Button } from "@/components/ui/button";
import { AdminDrawer } from "./drawer";
import { adminPages, AdminNav } from "./nav";

export function AdminFrame({ admin, children }: { admin: boolean; children: React.ReactNode }) {
  const { t } = useI18n();
  const segment = usePathname().split("/")[2];
  const current = adminPages.find(([path]) => path === segment)?.[0];
  // The sign-in page, and anyone who is not a verified administrator, get no admin menu.
  if (!admin || !current) return <>{children}</>;
  return (
    <main data-admin className="mx-auto grid w-full max-w-[96rem] grid-cols-[minmax(0,1fr)] gap-6 p-3 sm:p-6">
      <header className="flex w-full max-w-full flex-wrap items-center justify-between gap-1.5 md:gap-3">
        <div className="flex items-center gap-1 md:gap-0">
          <AdminDrawer current={current} />
          <Logo compact />
        </div>
        <div className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5 md:gap-2">
          <NotificationProvider><NotificationBell header /></NotificationProvider>
          <LanguageSwitcher compact /><ThemeSwitcher />
          <form action={adminSignOut}><Button type="submit" variant="outline" className="max-md:px-2.5 max-md:text-xs">{t("account.signOut")}</Button></form>
        </div>
      </header>
      {/* A side menu from tablet width up, like a settings page; phones use the panel behind the menu button. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 md:grid-cols-[14rem_minmax(0,1fr)] lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
        <aside className="sticky top-4 hidden max-h-[calc(100dvh-2rem)] overflow-y-auto md:block">
          <AdminNav current={current} />
        </aside>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-8">{children}</div>
      </div>
    </main>
  );
}
