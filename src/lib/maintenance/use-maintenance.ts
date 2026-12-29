"use client";

import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Maintenance } from "./status";

// One shared poll, however many parts of the page are asking.
const off: Maintenance = { enabled: false, message: "" };
let current = off;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

async function load() {
  if (document.hidden) return;
  try {
    const { data } = await createClient().rpc("maintenance_status");
    const next = data as Maintenance | null;
    // A failed read keeps what was last known.
    if (!next || (next.enabled === current.enabled && next.message === current.message)) return;
    current = next;
    listeners.forEach((notify) => notify());
  } catch {}
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) {
    void load();
    timer = setInterval(load, 20000);
    document.addEventListener("visibilitychange", load);
  }
  return () => {
    listeners.delete(notify);
    if (listeners.size) return;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", load);
  };
}

/** For explaining only. The server and the database do the blocking. */
export const useMaintenance = () => useSyncExternalStore(subscribe, () => current, () => off);
