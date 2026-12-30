export type LiveKitReport = {
  monthMinutes: number; limit: number; baseline: number | null; baselineAt: string | null; afterBaseline: number;
  activatedAt: string | null; lastEventAt: string | null; coversMonth: boolean; incomplete: number;
  sessions: number; totalSeconds: number; averageSeconds: number; averagePeople: number;
  daily: { day: string; minutes: number }[]; monthly: { month: string; minutes: number }[];
};

/**
 * This month's estimate: the confirmed figure plus what webhooks reported since, or webhooks alone.
 * Nothing is left over to claim when neither covers the whole month.
 */
export function monthEstimate(r: LiveKitReport) {
  const used = r.baseline === null ? r.monthMinutes : r.baseline + r.afterBaseline;
  const complete = r.baseline !== null || r.coversMonth;
  return { used, complete, remaining: complete ? Math.max(0, r.limit - used) : null };
}

export function webhookStatus(lastEventAt: string | null, now: number) {
  if (!lastEventAt) return "hook.never" as const;
  return now - Date.parse(lastEventAt) < 24 * 3600 * 1000 ? "hook.receiving" as const : "hook.quiet" as const;
}
