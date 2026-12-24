"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import { useI18n, type Locale } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

const noop = () => () => {};
const themes = [["light", Sun], ["dark", Moon], ["system", Monitor]] as const;

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  const { t } = useI18n();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return (
    <div role="group" aria-label={t("settings.theme")} className="flex rounded-full border border-border p-1">
      {themes.map(([value, Icon]) => (
        <button key={value} type="button" onClick={() => setTheme(value)} aria-label={t(`theme.${value}`)}
          title={t(`theme.${value}`)} aria-pressed={mounted && theme === value}
          className={cn("rounded-full p-1.5 transition", mounted && theme === value && "bg-foreground text-background")}>
          <Icon className="size-4" />
        </button>
      ))}
    </div>
  );
}

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();
  return (
    <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)} aria-label={t("settings.language")}
      className="h-10 rounded-full border border-border bg-background px-3 text-sm">
      <option value="en">English</option>
      <option value="id">Indonesia</option>
    </select>
  );
}
