"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n/provider";
import { buttonVariants } from "@/components/ui/button";

export function Pager({ page, total, href }: { page: number; total: number; href: (page: number) => string }) {
  const { t, locale } = useI18n();
  const pages = Math.max(1, Math.ceil(total / 20));
  if (pages === 1 && page === 1) return null;
  return (
    <nav className="flex items-center justify-center gap-3 text-sm">
      {page > 1 && <Link href={href(page - 1)} className={buttonVariants({ variant: "outline" })}>{t("common.previous")}</Link>}
      <span>{page.toLocaleString(locale)} / {pages.toLocaleString(locale)}</span>
      {page < pages && <Link href={href(page + 1)} className={buttonVariants({ variant: "outline" })}>{t("common.next")}</Link>}
    </nav>
  );
}
