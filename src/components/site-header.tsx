"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { LogoMark } from "./brand";
import { Button, buttonVariants } from "./ui/button";
import { LanguageSwitcher, ThemeSwitcher } from "./preferences";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" aria-label="AZLA" className="flex items-center gap-2 text-lg font-bold tracking-tight">
      <LogoMark />
      <span className={compact ? "max-sm:hidden" : undefined}>AZLA</span>
    </Link>
  );
}

export function SiteHeader() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const links = (["features", "pricing", "faq"] as const).map((key) => (
    <Link key={key} href={key === "pricing" ? "/pricing" : `/#${key}`} onClick={() => setOpen(false)} className="text-sm text-muted-foreground hover:text-foreground">
      {t(`nav.${key}`)}
    </Link>
  ));
  const actions = (
    <>
      <LanguageSwitcher />
      <ThemeSwitcher />
      <Link href="/sign-in" className={buttonVariants({ variant: "ghost" })}>{t("nav.signIn")}</Link>
      <Link href="/register" className={buttonVariants()}>{t("nav.register")}</Link>
    </>
  );
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Logo />
        <nav className="hidden gap-6 lg:flex">{links}</nav>
        <div className="hidden items-center gap-2 lg:flex">{actions}</div>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t("nav.menu")} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </Button>
      </div>
      {open && (
        <div className="flex flex-col gap-4 border-t border-border px-5 py-4 lg:hidden">
          {links}
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        </div>
      )}
    </header>
  );
}
