"use client";

import { useSyncExternalStore } from "react";

export type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((notify) => notify());

// Attached when the module loads: the browser may fire the event before any component mounts.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallEvent;
    changed();
  });
  window.addEventListener("appinstalled", () => { deferred = null; installed = true; changed(); });
}

const subscribe = (notify: () => void) => { listeners.add(notify); return () => { listeners.delete(notify); }; };
/** True inside the installed app window (including the Android package). */
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export function useInstall() {
  const state = useSyncExternalStore(subscribe,
    () => (installed || standalone() ? "installed" : deferred ? "ready" : "manual"),
    () => "unknown");

  /** Returns false when the browser has no dialog to show. */
  async function prompt() {
    const event = deferred;
    if (!event) return false;
    // The browser allows each event to be used once.
    deferred = null;
    await event.prompt();
    await event.userChoice;
    changed();
    return true;
  }
  return { state: state as "installed" | "ready" | "manual" | "unknown", prompt };
}
