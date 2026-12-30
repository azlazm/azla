export const DISMISS_DAYS = 30;

/** A dismissed offer stays away for a month. */
export const offerAllowed = (dismissedAt: string | null, now: number) =>
  !dismissedAt || !(now - Number(dismissedAt) < DISMISS_DAYS * 86_400_000);

/** Which written steps fit this browser when it offers no install dialog of its own. */
export function installGuide(userAgent: string, touchPoints = 0): "ios" | "android" | "mac" | "desktop" | "other" {
  // iPadOS announces itself as a Mac, so touch support tells them apart.
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return "ios";
  if (/Android/.test(userAgent)) return "android";
  if (/Chrome|Edg\//.test(userAgent)) return "desktop";
  // Safari on a Mac has "Add to Dock" but no install dialog a page can open.
  if (/Macintosh/.test(userAgent) && /Safari/.test(userAgent) && !/Firefox/.test(userAgent)) return "mac";
  return "other";
}
