"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import { clampZoom, maxZoom, minZoom, zoomStep } from "@/lib/meetings/zoom";

/** Enlarges a shared screen inside its own box. The box keeps its size, so no other tile changes. */
export function ScreenZoom({ controls, children }: { controls: boolean; children: ReactNode }) {
  const { t } = useI18n();
  const view = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const shown = useRef(1);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  // A smaller tile in the strip always shows the whole picture.
  const scale = controls ? zoom : 1;

  // Keeps the middle of what was being read in the middle.
  useLayoutEffect(() => {
    const box = view.current;
    const before = shown.current;
    shown.current = scale;
    if (!box || before === scale) return;
    const ratio = scale / before;
    box.scrollLeft = (box.scrollLeft + box.clientWidth / 2) * ratio - box.clientWidth / 2;
    box.scrollTop = (box.scrollTop + box.clientHeight / 2) * ratio - box.clientHeight / 2;
  }, [scale]);

  // Ctrl + wheel and two-finger pinch enlarge this picture only, not the whole page.
  // These listeners must be able to stop the browser's own zoom.
  useEffect(() => {
    const box = view.current;
    if (!box || !controls) return;
    let pinch = 0;
    const apart = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((now) => clampZoom(now * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    };
    const start = (e: TouchEvent) => { pinch = e.touches.length === 2 ? apart(e) : 0; };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinch) return;
      e.preventDefault();
      const next = apart(e);
      const ratio = next / pinch;
      pinch = next;
      setZoom((now) => clampZoom(now * ratio));
    };
    box.addEventListener("wheel", wheel, { passive: false });
    box.addEventListener("touchstart", start, { passive: true });
    box.addEventListener("touchmove", move, { passive: false });
    return () => {
      box.removeEventListener("wheel", wheel);
      box.removeEventListener("touchstart", start);
      box.removeEventListener("touchmove", move);
    };
  }, [controls]);

  // A mouse drags the enlarged picture; a finger scrolls it natively.
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const box = view.current;
    if (!box || e.pointerType !== "mouse" || scale === 1) return;
    drag.current = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop };
    box.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const box = view.current;
    if (!box || !drag.current) return;
    box.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
    box.scrollTop = drag.current.top - (e.clientY - drag.current.y);
  };
  const up = () => { drag.current = null; };
  const button = "grid size-11 place-items-center rounded-full hover:bg-white/20 disabled:opacity-40";

  return (
    <>
      <div ref={view} dir="ltr" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className={`absolute inset-0 overscroll-contain ${scale > 1 ? "cursor-grab overflow-auto active:cursor-grabbing" : "overflow-hidden"}`}
        style={{ touchAction: controls ? "pan-x pan-y" : undefined }}>
        <div style={{ width: `${scale * 100}%`, height: `${scale * 100}%` }}>{children}</div>
      </div>
      {controls && (
        <div role="group" aria-label={t("zoom.title")} dir="ltr" onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2 end-2 z-10 flex items-center rounded-full bg-black/75 text-white shadow-lg">
          <button type="button" className={button} aria-label={t("zoom.out")} title={t("zoom.out")} disabled={zoom <= minZoom} onClick={() => setZoom((now) => clampZoom(now - zoomStep))}><Minus className="size-5" /></button>
          <span role="status" className="min-w-12 text-center text-sm tabular-nums">{Math.round(zoom * 100)}%</span>
          <button type="button" className={button} aria-label={t("zoom.in")} title={t("zoom.in")} disabled={zoom >= maxZoom} onClick={() => setZoom((now) => clampZoom(now + zoomStep))}><Plus className="size-5" /></button>
          <button type="button" className={button} aria-label={t("zoom.reset")} title={t("zoom.reset")} disabled={zoom === 1} onClick={() => setZoom(1)}><RotateCcw className="size-4" /></button>
        </div>
      )}
    </>
  );
}
