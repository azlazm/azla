"use client";

import { useCallback, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

type Row = { id: number; user_id: string; emoji: string };

/** Reactions through the database, for when the video connection cannot carry them. */
export function useReactions(meeting: string, userId: string, active: boolean, onReaction: (emoji: string, user: string, key: string) => void) {
  const handler = useRef(onReaction);
  useEffect(() => { handler.current = onReaction; });

  useEffect(() => {
    if (!active) return;
    const supabase = createClient();
    const channel = supabase?.channel(`reactions-${meeting}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "meeting_reactions", filter: `meeting_id=eq.${meeting}` }, (change) => {
        const row = change.new as Row;
        // The sender has already seen it.
        if (row.user_id !== userId) handler.current(row.emoji, row.user_id, `db-${row.id}`);
      })
      .subscribe();
    return () => { if (supabase && channel) void supabase.removeChannel(channel); };
  }, [meeting, userId, active]);

  return useCallback(async (emoji: string) => {
    await createClient()?.rpc("send_reaction", { p_meeting: meeting, p_emoji: emoji });
  }, [meeting]);
}
