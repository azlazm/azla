"use client";

import Link from "next/link";
import { Crown, Flag, Image as Picture, LayoutDashboard, Megaphone, Scale, ScrollText, Server, Users, Video, Wrench, type LucideIcon } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { cn } from "@/lib/utils";

export const adminPages = [
  ["dashboard", "admin.dashboard", LayoutDashboard], ["users", "admin.users", Users], ["meetings", "admin.meetings", Video],
  ["reports", "admin.reports", Flag], ["appeals", "appeal.title", Scale], ["announcements", "admin.announcements", Megaphone],
  ["premium", "admin.premium", Crown], ["backgrounds", "background.title", Picture], ["audit-logs", "admin.audit", ScrollText],
  ["maintenance", "maint.nav", Wrench], ["video", "video.nav", Server],
] as const satisfies readonly (readonly [string, MessageKey, LucideIcon])[];

export type AdminPath = (typeof adminPages)[number][0];
/** Kept here so both the side menu and the phone panel list exactly the same pages. */
export function AdminNav({ current, onPick, className }: { current: AdminPath; onPick?: () => void; className?: string }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("nav.menu")} className={cn("grid content-start gap-1", className)}>
      {adminPages.map(([path, label, Icon]) => (
        <Link key={path} href={`/admin/${path}`} aria-current={current === path ? "page" : undefined} onClick={onPick}
          className={cn("flex w-full items-center gap-4 rounded-full px-4 py-3 text-start text-sm font-medium transition", current === path ? "bg-foreground text-background" : "hover:bg-muted")}>
          <Icon className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{t(label)}</span>
        </Link>
      ))}
    </nav>
  );
}
