/** Which build this browser is running; set while building (see next.config.ts). */
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "";

export const isNewer = (server: unknown, mine: string) => typeof server === "string" && server !== "" && mine !== "" && server !== mine;

let meeting = false;
const listeners = new Set<() => void>();

export function setMeetingActive(active: boolean) {
  meeting = active;
  listeners.forEach((notify) => notify());
}
export const meetingActive = () => meeting;
export function watchMeeting(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}
