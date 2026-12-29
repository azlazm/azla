"use client";

import { useI18n } from "@/lib/i18n/provider";
import { LanguageSwitcher, ThemeSwitcher } from "./preferences";
import { InstallCard } from "./pwa/install";

export function Settings() {
  const { t } = useI18n();
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">{t("app.settings")}</h1>
      <div className="mt-8 grid max-w-md gap-4">
        <div className="flex items-center justify-between"><span>{t("settings.theme")}</span><ThemeSwitcher /></div>
        <div className="flex items-center justify-between"><span>{t("settings.language")}</span><LanguageSwitcher /></div>
        <InstallCard />
      </div>
    </>
  );
}
