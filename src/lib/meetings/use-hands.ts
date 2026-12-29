"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { record, recordPaint } from "@/lib/perf";
import { mergeHands, sortHands, type Hand, type Pending } from "./hands";

/**
 * Raised hands. A change shows at once (from this device or a LiveKit message) and is
 * then checked against the database, which decides and keeps it across reconnects.
 */
export function useHands(meeting: string, userId: string, onRaised: (fresh: Hand[]) => void) {
  const [saved, setSaved] = useState<Hand[] | null>(null);
  const [pending, setPending] = useState<Pending>({});
  const notify = useRef(onRaised);
  const reload = useRef<() => void>(() => {});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const announced = useRef<Set<string> | null>(null);
  const hands = useMemo(() => mergeHands(saved ?? [], pending), [saved, pending]);
  useEffect(() => { notify.current = onRaised; }, [onRaised]);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    let live = false;
    let latest = 0;
    const load = async () => {
      const request = ++latest;
      const { data, error } = await supabase.from("meeting_participants").select("user_id, raised_at:hand_raised_at")
        .eq("meeting_id", meeting).eq("status", "admitted").not("hand_raised_at", "is", null);
      if (!active || request !== latest || error) return;
      const next = sortHands((data ?? []) as Hand[]);
      setSaved(next);
      // Drop pending changes the database now agrees with.
      setPending((now) => Object.fromEntries(Object.entries(now).filter(([user, hand]) => next.some((h) => h.user_id === user) !== Boolean(hand))));
    };
    reload.current = load;
    load();
    const channel = supabase.channel(`hands-${meeting}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "meeting_participants", filter: `meeting_id=eq.${meeting}` }, load)
      .subscribe((status) => { live = status === "SUBSCRIBED"; if (live) load(); });
    let ticks = 0;
    const timer = setInterval(() => { if (!document.hidden && (!live || ++ticks % 4 === 0)) load(); }, 3000);
    return () => { active = false; clearInterval(timer); supabase.removeChannel(channel); };
  }, [meeting]);

  useEffect(() => {
    if (saved === null) return;
    // Hands already up when the page opens are not announced.
    const known = announced.current ?? new Set(saved.map((h) => h.user_id));
    const fresh = hands.filter((h) => h.user_id !== userId && !known.has(h.user_id));
    announced.current = new Set(hands.map((h) => h.user_id));
    if (fresh.length) notify.current(fresh);
  }, [hands, saved, userId]);

  /** Shows a change until the database agrees, or for six seconds at most. */
  const show = useCallback((user: string, raised: boolean) => {
    setPending((now) => ({ ...now, [user]: raised ? { user_id: user, raised_at: new Date().toISOString() } : null }));
    clearTimeout(timers.current.get(user));
    timers.current.set(user, setTimeout(() => {
      setPending((now) => { const next = { ...now }; delete next[user]; return next; });
      reload.current();
    }, 6000));
    setTimeout(() => reload.current(), 1000);
  }, []);

  const setHand = useCallback(async (user: string, raised: boolean) => {
    recordPaint();
    show(user, raised);
    const start = performance.now();
    const { error } = await createClient().rpc("set_hand", { p_meeting: meeting, p_user: user, p_raised: raised });
    record("save", performance.now() - start);
    if (error) setPending((now) => { const next = { ...now }; delete next[user]; return next; });
    reload.current();
    return !error;
  }, [meeting, show]);

  const clearAll = useCallback(async () => {
    hands.forEach((hand) => show(hand.user_id, false));
    const { error } = await createClient().rpc("clear_hands", { p_meeting: meeting });
    reload.current();
    return !error;
  }, [meeting, hands, show]);

  return { hands, show, setHand, clearAll };
}
