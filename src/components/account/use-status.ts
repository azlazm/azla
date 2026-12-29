"use client";

import { useCallback, useEffect, useState } from "react";
import type { AccountStatus } from "@/lib/appeals/schema";
import { createClient } from "@/lib/supabase/client";

type Value = { ready: boolean; userId: string | null; status: AccountStatus | null; failed: boolean };

/**
 * The signed-in person's own account status. With `live`, it follows changes through
 * their notifications and also asks again every 30 seconds in case Realtime is down.
 */
export function useAccountStatus(live = false) {
  const [value, setValue] = useState<Value>({ ready: false, userId: null, status: null, failed: false });
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let current = true;
    const supabase = createClient();
    (async () => {
      const userId = (await supabase.auth.getSession()).data.session?.user.id ?? null;
      const result = userId ? await supabase.rpc("my_account_status") : null;
      if (!current) return;
      // A failed refresh keeps what was already known, so a restriction is never cleared by an error.
      setValue((now) => ({
        ready: true, userId,
        status: result && !result.error ? (result.data as AccountStatus) : userId ? now.status : null,
        failed: Boolean(result?.error),
      }));
    })();
    return () => { current = false; };
  }, [version]);

  const userId = value.userId;
  useEffect(() => {
    if (!live || !userId) return;
    const supabase = createClient();
    const channel = supabase.channel(`account:${userId}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, refresh)
      .subscribe();
    const timer = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 30_000);
    window.addEventListener("focus", refresh);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); void supabase.removeChannel(channel); };
  }, [live, userId, refresh]);

  return { ...value, refresh };
}
