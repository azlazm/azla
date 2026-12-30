"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type Backup = { connection: "primary" | "backup" | null; optimizing: boolean; room?: number };

export async function videoRequest(code: string, action: "state" | "token" | "joined") {
  try {
    const response = await fetch("/api/video", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, action }) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/** Keeps every page of a meeting on the same connection. A failed request changes nothing. */
export function useBackup(code: string, meeting: string, connected: boolean, joined: boolean) {
  const [backup, setBackup] = useState<Backup>({ connection: "primary", optimizing: false });
  const onBackup = joined && backup.connection === "backup";
  const active = connected || onBackup;
  const check = useCallback(async () => {
    const next = (await videoRequest(code, "state")) as Backup | null;
    if (next) setBackup(next);
    return next;
  }, [code]);

  useEffect(() => {
    if (!active) return;
    const first = setTimeout(check, 0);
    const timer = setInterval(check, 15000);
    const supabase = createClient();
    // An instant nudge when the meeting changes; the timer covers a missed one.
    const channel = supabase?.channel(`video:${meeting}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "video_signals", filter: `meeting_id=eq.${meeting}` }, () => void check())
      .subscribe();
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, [active, check, meeting]);

  return { ...backup, onBackup, check };
}
