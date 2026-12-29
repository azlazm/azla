"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { en, type MessageKey } from "./en";
import { id } from "./id";
import { direction, isLocale, type Locale } from "./locales";

export type { Locale };
type Dictionary = Record<MessageKey, string>;
const dictionaries: Partial<Record<Locale, Dictionary>> = { en, id };
// Downloaded only by people who choose them.
const loaders: Partial<Record<Locale, () => Promise<Dictionary>>> = {
  es: () => import("./es").then((m) => m.es),
  ar: () => import("./ar").then((m) => m.ar),
  zh: () => import("./zh").then((m) => m.zh),
  pt: () => import("./pt").then((m) => m.pt),
  fr: () => import("./fr").then((m) => m.fr),
  de: () => import("./de").then((m) => m.de),
  ja: () => import("./ja").then((m) => m.ja),
};
const STORAGE_KEY = "azla-locale";
const listeners = new Set<() => void>();
let memory: Locale = "en";

function read(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLocale(saved)) return saved;
  } catch {}
  return memory;
}
function write(locale: Locale) {
  memory = locale;
  try { localStorage.setItem(STORAGE_KEY, locale); } catch {}
  listeners.forEach((notify) => notify());
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => { listeners.delete(notify); window.removeEventListener("storage", notify); };
}

type Value = { locale: Locale; setLocale: (l: Locale) => void; t: (k: MessageKey) => string };
const I18nContext = createContext<Value>({ locale: "en", setLocale: write, t: (k) => en[k] });

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const locale = useSyncExternalStore(subscribe, read, () => "en" as const);
  const [, setLoaded] = useState<Locale | null>(null);
  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : locale; // picks Simplified Chinese glyphs
    document.documentElement.dir = direction(locale);
    if (!dictionaries[locale]) loaders[locale]?.().then((d) => { dictionaries[locale] = d; setLoaded(locale); }).catch(() => {});
  }, [locale]);
  return (
    <I18nContext.Provider value={{ locale, setLocale: write, t: (k) => (dictionaries[locale] ?? en)[k] }}>
      {children}
    </I18nContext.Provider>
  );
}
export const useI18n = () => useContext(I18nContext);

/** True once the person picked a language on this device. */
export function hasSavedLocale(): boolean {
  try { return isLocale(localStorage.getItem(STORAGE_KEY)); } catch { return false; }
}
