/** Interaction timings measured in this browser, in milliseconds. */
export type Metric = "nav" | "paint" | "save" | "remote" | "server";
const samples: Record<Metric, number[]> = { nav: [], paint: [], save: [], remote: [], server: [] };

export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

export function record(metric: Metric, ms: number) {
  samples[metric] = [...samples[metric].slice(-99), Math.round(ms)];
  if (process.env.NODE_ENV !== "production") console.info(JSON.stringify({ metric, ms: Math.round(ms) }));
}

export const summary = () => (Object.keys(samples) as Metric[]).map((metric) => ({
  metric, count: samples[metric].length, p50: percentile(samples[metric], 50), p95: percentile(samples[metric], 95),
}));

/** Time from now until the browser has painted the next frame. */
export function recordPaint() {
  const start = performance.now();
  requestAnimationFrame(() => requestAnimationFrame(() => record("paint", performance.now() - start)));
}
