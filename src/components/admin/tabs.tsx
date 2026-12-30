"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";

const arrow = "hidden size-8 shrink-0 place-items-center rounded-full border border-border hover:bg-muted md:grid";

/**
 * The admin tabs on one line. Phones swipe; wider screens also get arrows while some tabs are out of
 * view, since the scrollbar is hidden. The current page's tab is brought into view.
 */
export function AdminTabs({ current, children }: { current: string; children: React.ReactNode }) {
  const { locale } = useI18n();
  const nav = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  // Compares positions on screen, so it works the same in right-to-left languages.
  const measure = useCallback(() => {
    const box = nav.current?.getBoundingClientRect();
    if (!box) return;
    const tabs = [...nav.current!.children].map((tab) => tab.getBoundingClientRect());
    const left = tabs.some((tab) => tab.left < box.left - 1);
    const right = tabs.some((tab) => tab.right > box.right + 1);
    setMore((old) => (old.left === left && old.right === right ? old : { left, right }));
  }, []);

  const overflowing = more.left || more.right;

  useEffect(() => {
    const list = nav.current;
    const active = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !active) return;
    const box = list.getBoundingClientRect(), tab = active.getBoundingClientRect();
    // Moves only the tab strip, never the page.
    list.scrollLeft += tab.left + tab.width / 2 - (box.left + box.width / 2);
    measure();
    // Not on every scroll: only when the page, the language or the space for arrows changes.
  }, [current, locale, overflowing, measure]);

  useEffect(() => {
    if (!nav.current) return;
    const watch = new ResizeObserver(measure);
    watch.observe(nav.current);
    [...nav.current.children].forEach((tab) => watch.observe(tab));
    return () => watch.disconnect();
  }, [locale, measure]);

  const move = (way: 1 | -1) => nav.current?.scrollBy({ left: way * nav.current.clientWidth * 0.7, behavior: "smooth" });

  return (
    <div className="flex min-w-0 items-center gap-1">
      {(more.left || more.right) && <button type="button" tabIndex={-1} aria-hidden onClick={() => move(-1)} disabled={!more.left} className={`${arrow} disabled:opacity-30`}><ChevronLeft className="size-4" /></button>}
      <nav ref={nav} onScroll={measure}
        className="flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {children}
      </nav>
      {(more.left || more.right) && <button type="button" tabIndex={-1} aria-hidden onClick={() => move(1)} disabled={!more.right} className={`${arrow} disabled:opacity-30`}><ChevronRight className="size-4" /></button>}
    </div>
  );
}
