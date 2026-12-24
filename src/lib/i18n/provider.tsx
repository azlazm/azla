"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { en, type MessageKey } from "./en";
import { id } from "./id";

export type Locale = "en" | "id";
const dictionaries = { en, id };
const STORAGE_KEY = "azla-locale";
const listeners = new Set<() => void>();
let memory: Locale = "en";

function read(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "id") return saved;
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
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  return (
    <I18nContext.Provider value={{ locale, setLocale: write, t: (k) => dictionaries[locale][k] }}>
      {children}
    </I18nContext.Provider>
  );
}
export const useI18n = () => useContext(I18nContext);
