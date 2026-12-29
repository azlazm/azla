"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { nextIndex } from "@/lib/carousel";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

const reduced = "(prefers-reduced-motion: reduce)";
function watchMotion(notify: () => void) {
  const query = window.matchMedia(reduced);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/**
 * Horizontal cards on a scroll-snap strip. Moves by itself only when motion is welcome,
 * the strip is on screen and nobody is pointing at, focusing or touching it.
 */
export function Carousel({ label, items }: { label: string; items: { key: string; node: React.ReactNode }[] }) {
  const { t } = useI18n();
  const rail = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const still = useSyncExternalStore(watchMotion, () => window.matchMedia(reduced).matches, () => true);

  /** Scrolls the strip only, never the page. Measured from the reading start, so it also works right to left. */
  const go = useCallback((target: number) => {
    const box = rail.current;
    const card = box?.children[target] as HTMLElement | undefined;
    if (!box || !card) return;
    const rtl = getComputedStyle(box).direction === "rtl";
    const from = box.getBoundingClientRect();
    const to = card.getBoundingClientRect();
    box.scrollBy({ left: rtl ? to.right - from.right : to.left - from.left, behavior: window.matchMedia(reduced).matches ? "auto" : "smooth" });
  }, []);

  /** How far the strip has moved tells which card leads and whether the end is reached. */
  const measure = useCallback(() => {
    const box = rail.current;
    const first = box?.children[0] as HTMLElement | undefined;
    if (!box || !first) return;
    const step = first.offsetWidth + 16;
    const max = box.scrollWidth - box.clientWidth;
    const moved = Math.abs(box.scrollLeft);
    setIndex(moved >= max - 4 ? items.length - 1 : Math.round(moved / step));
  }, [items.length]);

  useEffect(() => {
    const box = rail.current;
    if (!box) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.4 });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const playing = !still && !stopped && !hovered && !focused && visible;
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => { if (!document.hidden) go(nextIndex(index, 1, items.length)); }, 6000);
    return () => clearInterval(timer);
  }, [playing, index, items.length, go]);

  return (
    <div role="group" aria-roledescription="carousel" aria-label={label}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setHovered(true); }} onPointerLeave={() => setHovered(false)}
      // A finger on the cards stops the movement for good; the person is reading at their own pace.
      onTouchStart={() => setStopped(true)}
      onFocus={() => setFocused(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}>
      <ul ref={rail} onScroll={measure} tabIndex={0} className="az-rail">
        {items.map((item, i) => (
          <li key={item.key} aria-roledescription="slide" aria-label={`${i + 1} / ${items.length}`}>{item.node}</li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
        <Button type="button" variant="outline" size="icon" aria-label={t("common.previous")} onClick={() => go(nextIndex(index, -1, items.length))}>
          <ChevronLeft className="size-5 rtl:rotate-180" aria-hidden />
        </Button>
        {/* Fifteen dots do not fit on a phone, so it gets a counter. */}
        <span aria-hidden dir="ltr" className="min-w-16 text-center text-sm tabular-nums text-muted-foreground sm:hidden">{index + 1} / {items.length}</span>
        <div className="hidden max-w-full flex-wrap justify-center sm:flex">
          {items.map((item, i) => (
            <button key={item.key} type="button" aria-label={`${i + 1} / ${items.length}`} aria-current={i === index ? "true" : undefined}
              onClick={() => go(i)} className="grid size-6 place-items-center">
              <span className={cn("h-2 rounded-full transition-all", i === index ? "w-5 bg-primary" : "w-2 bg-border")} />
            </button>
          ))}
        </div>
        <Button type="button" variant="outline" size="icon" aria-label={t("common.next")} onClick={() => go(nextIndex(index, 1, items.length))}>
          <ChevronRight className="size-5 rtl:rotate-180" aria-hidden />
        </Button>
        {!still && (
          <Button type="button" variant="ghost" size="icon" aria-label={t(stopped ? "carousel.play" : "carousel.pause")} onClick={() => setStopped(!stopped)}>
            {stopped ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
          </Button>
        )}
      </div>
    </div>
  );
}
