"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n/provider";
import type { Upcoming } from "@/lib/features";
import { buttonVariants } from "./ui/button";
import { LanguageSwitcher, ThemeSwitcher } from "./preferences";

export function AppHome() {
  const { t } = useI18n();
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">{t("app.welcome")}</h1>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/start" className={buttonVariants()}>{t("hero.start")} · {t("soon")}</Link>
        <Link href="/join" className={buttonVariants({ variant: "outline" })}>{t("hero.join")} · {t("soon")}</Link>
      </div>
      <p className="mt-8 rounded-2xl border border-dashed border-border p-10 text-center text-muted-foreground">{t("app.empty")}</p>
    </>
  );
}

export function Settings() {
  const { t } = useI18n();
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">{t("app.settings")}</h1>
      <div className="mt-8 grid max-w-md gap-4">
        <div className="flex items-center justify-between"><span>{t("settings.theme")}</span><ThemeSwitcher /></div>
        <div className="flex items-center justify-between"><span>{t("settings.language")}</span><LanguageSwitcher /></div>
      </div>
    </>
  );
}

export function ComingSoon({ feature }: { feature: Upcoming }) {
  const { t } = useI18n();
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-4 p-6 text-center">
      <p className="rounded-full border border-border px-3 py-1 text-xs">{t("soon")}</p>
      <h1 className="text-4xl font-bold tracking-tight">{t(`feature.${feature}`)}</h1>
      <p className="text-muted-foreground">{t("coming.body")}</p>
      <Link href="/" className={buttonVariants({ variant: "outline" })}>{t("coming.back")}</Link>
    </main>
  );
}
