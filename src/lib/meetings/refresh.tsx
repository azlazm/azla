"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { RoomData } from "./room-data";

const Refresh = createContext<() => Promise<void>>(async () => {});
export const RoomRefresh = Refresh.Provider;
export const useRoomRefresh = () => useContext(Refresh);

/** The meeting data on screen: what the page came with, replaced by newer readings without any reload. */
export function useRoomData<T extends RoomData>(initial: T) {
  const [fresh, setFresh] = useState<{ base: T; data: T } | null>(null);
  const base = useRef(initial);
  useEffect(() => { base.current = initial; });
  const busy = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const code = initial.lobby.code;
  const refresh = useCallback(() => {
    // One request at a time; a change announced while one is under way gets one more.
    if (busy.current) { again.current = true; return busy.current; }
    busy.current = (async () => {
      do {
        again.current = false;
        // Taken before asking: if the server renders the page meanwhile, this older answer is ignored.
        const from = base.current;
        try {
          const response = await fetch(`/api/meetings/${code}`, { cache: "no-store" });
          if (response.status === 401) return window.location.assign(`/sign-in?next=/m/${code}`);
          if (response.status === 403) return window.location.assign("/suspended");
          if (!response.ok) return;
          const next = (await response.json()) as RoomData;
          setFresh({ base: from, data: { ...from, ...next } });
        } catch {
          // Offline for a moment: the next round tries again.
        }
      } while (again.current);
    })().finally(() => { busy.current = null; });
    return busy.current;
  }, [code]);
  // A page rendered again by the server is newer than anything read before it.
  return [fresh && fresh.base === initial ? fresh.data : initial, refresh] as const;
}
