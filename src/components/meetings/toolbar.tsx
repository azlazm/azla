"use client";

import type { ReactNode } from "react";

type Props = { label: string; icon: ReactNode; onClick: () => void; active?: boolean; off?: boolean; danger?: boolean; busy?: boolean; disabled?: boolean; badge?: number; wide?: boolean };

/** A round meeting control with a touch target of at least 48px. `wide` controls move to "More" on phones. */
export function ToolButton({ label, icon, onClick, active, off, danger, busy, disabled, badge, wide }: Props) {
  const tone = danger ? "bg-red-600 text-white hover:bg-red-700" : off ? "bg-red-600/15 text-red-600 dark:text-red-400"
    : active ? "bg-foreground text-background" : "bg-muted hover:opacity-80";
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={label} aria-label={label} aria-pressed={active} aria-busy={busy}
      className={`relative size-12 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-40 ${tone} ${busy ? "animate-pulse" : ""} ${wide ? "hidden lg:grid" : "grid"}`}>
      {icon}
      {badge ? <span className="absolute -end-1 -top-1 min-w-5 rounded-full bg-amber-400 px-1 text-xs font-bold text-black">{badge > 99 ? "99+" : badge}</span> : null}
    </button>
  );
}
