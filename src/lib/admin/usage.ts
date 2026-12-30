/** LiveKit's included minutes reset on the first day of each calendar month at 00:00 UTC. */
export function usagePeriod(now: Date) {
  const year = now.getUTCFullYear(), month = now.getUTCMonth();
  return { start: new Date(Date.UTC(year, month, 1)), end: new Date(Date.UTC(year, month + 1, 0)), reset: new Date(Date.UTC(year, month + 1, 1)) };
}

export type UsageFigures = { livekitLimit: number; livekitUsed: number; usageKnown: boolean; livekitConfirmed?: number | null; livekitCounted?: number };

/** `remaining` is null when nothing covers the whole month, so no figure is claimed. */
export function summarise(u: UsageFigures) {
  const confirmed = u.livekitConfirmed ?? null;
  return { confirmed, counted: u.livekitCounted ?? null, total: u.livekitUsed, remaining: u.usageKnown ? Math.max(0, u.livekitLimit - u.livekitUsed) : null };
}
