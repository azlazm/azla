/** Times are stored as instants and shown in the device's IANA zone. Reports use Asia/Makassar. */
export const FALLBACK_ZONE = "Asia/Makassar";

export function deviceZone(): string {
  try { return new Intl.DateTimeFormat().resolvedOptions().timeZone || FALLBACK_ZONE; }
  catch { return FALLBACK_ZONE; }
}

function formatter(locale: string, zone: string, options: Intl.DateTimeFormatOptions) {
  try { return new Intl.DateTimeFormat(locale, { ...options, timeZone: zone }); }
  catch { return new Intl.DateTimeFormat(locale, { ...options, timeZone: FALLBACK_ZONE }); }
}

/** Date and time with the zone named, so nobody has to guess which clock it is. */
export const formatDateTime = (value: string, locale: string, zone = deviceZone()) =>
  formatter(locale, zone, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }).format(new Date(value));

/** Compact clock time for chat and queues. */
export const formatTime = (value: string, locale: string, seconds = false, zone = deviceZone()) =>
  formatter(locale, zone, { hour: "2-digit", minute: "2-digit", ...(seconds && { second: "2-digit" }) }).format(new Date(value));

function offset(at: number, zone: string) {
  const parts = formatter("en-US", zone, { hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(at));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - Math.floor(at / 1000) * 1000;
}

/** The last second of a calendar day (YYYY-MM-DD) in a zone, as an ISO instant. */
export function endOfDay(date: string, zone = FALLBACK_ZONE) {
  const wall = Date.parse(`${date}T23:59:59Z`);
  const guess = wall - offset(wall, zone);
  return new Date(wall - offset(guess, zone)).toISOString();
}
