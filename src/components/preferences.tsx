"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Check, ChevronDown, Monitor, Moon, Sun } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { locales, type Locale } from "@/lib/i18n/locales";
import { cn } from "@/lib/utils";
import { Flag } from "./flag";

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

/** A list box of our own, because a native select cannot show the flags. */
/** `compact` shows only the flag on small screens. The button keeps its full spoken label. */
export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const current = locales.find((l) => l.code === locale) ?? locales[0];

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    // Opens upwards when there is no room below, and stays inside the screen.
    const box = list.current;
    const anchor = button.current?.getBoundingClientRect();
    if (!box || !anchor) return;
    if (window.innerHeight - anchor.bottom < box.offsetHeight && anchor.top > box.offsetHeight) box.style.bottom = "100%";
    const at = box.getBoundingClientRect();
    if (at.left < 8) box.style.transform = `translateX(${8 - at.left}px)`;
    else if (at.right > window.innerWidth - 8) box.style.transform = `translateX(${window.innerWidth - 8 - at.right}px)`;
  }, [open]);
  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);

  function show() {
    setActive(Math.max(0, locales.indexOf(current)));
    setOpen(true);
  }
  function close() {
    setOpen(false);
    button.current?.focus();
  }
  function choose(code: Locale) {
    setLocale(code);
    close();
  }
  function onKey(e: React.KeyboardEvent) {
    const move: Record<string, number> = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: locales.length - 1 };
    if (e.key in move) setActive((move[e.key] + locales.length) % locales.length);
    else if (e.key === "Enter" || e.key === " ") choose(locales[active].code);
    else if (e.key === "Escape") close();
    else if (e.key === "Tab") return setOpen(false);
    else return;
    e.preventDefault();
  }

  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={button} type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
        aria-label={`${t("settings.language")}: ${current.label}`} onClick={() => (open ? close() : show())}
        onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(); } }}
        className="flex h-10 items-center gap-2 rounded-full border border-border bg-background px-3 text-sm max-md:gap-1 max-md:px-2">
        <Flag code={current.code} /><span lang={current.code} className={cn(compact && "max-md:hidden")}>{current.label}</span><ChevronDown className="size-4" aria-hidden />
      </button>
      {open && (
        <ul ref={list} id={id} role="listbox" tabIndex={-1} aria-label={t("settings.language")} aria-activedescendant={`${id}-${active}`} onKeyDown={onKey}
          className="absolute end-0 z-50 max-h-64 w-52 overflow-y-auto rounded-xl border border-border bg-background p-1 text-sm shadow-lg">
          {locales.map((l, i) => (
            <li key={l.code} id={`${id}-${i}`} role="option" aria-selected={l.code === locale}
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => choose(l.code)}
              className={cn("flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2", i === active && "bg-muted", l.code === locale && "font-semibold")}>
              <Flag code={l.code} /><span lang={l.code} className="flex-1 text-start">{l.label}</span>{l.code === locale && <Check className="size-4" aria-hidden />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
