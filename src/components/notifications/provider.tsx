"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Notification } from "@/lib/notifications/describe";

const PAGE = 20;
type Data = { items: Notification[]; unread: number; total: number; status: "loading" | "ready" | "error" };
type Value = Data & { markRead: (id: string) => void; markAll: () => void; loadMore: () => void; retry: () => void };
const Context = createContext<Value | null>(null);

/** One query and one Realtime subscription shared by the bell and the list. */
export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<Data>({ items: [], unread: 0, total: 0, status: "loading" });

  useEffect(() => {
    createClient().auth.getUser().then(({ data: auth }) => setUserId(auth.user?.id ?? null));
  }, []);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    const supabase = createClient();
    Promise.all([
      supabase.from("notifications").select("id, kind, title, message, link, payload, read_at, created_at", { count: "exact" })
        .eq("user_id", userId).order("created_at", { ascending: false }).limit(limit),
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null),
    ]).then(([list, unread]) => {
      if (!current) return;
      if (list.error || unread.error) setData((now) => ({ ...now, status: "error" }));
      else setData({ items: list.data as Notification[], total: list.count ?? 0, unread: unread.count ?? 0, status: "ready" });
    });
    return () => { current = false; };
  }, [userId, limit, version]);

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout>;
    // Several changes at once (for example "mark all") cause one reload.
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => setVersion((v) => v + 1), 300); };
    const channel = supabase.channel(`notifications:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, refresh)
      .subscribe();
    // Catches up after the tab was asleep or the connection dropped.
    window.addEventListener("focus", refresh);
    return () => { clearTimeout(timer); window.removeEventListener("focus", refresh); void supabase.removeChannel(channel); };
  }, [userId]);

  // Row level security limits both updates to the reader's own rows.
  async function mark(id: string | null) {
    if (!userId) return;
    const at = new Date().toISOString();
    setData((now) => {
      const hit = now.items.filter((n) => !n.read_at && (id === null || n.id === id)).length;
      return { ...now, unread: id === null ? 0 : now.unread - hit, items: now.items.map((n) => (id === null || n.id === id ? { ...n, read_at: n.read_at ?? at } : n)) };
    });
    const query = createClient().from("notifications").update({ read_at: at }).eq("user_id", userId).is("read_at", null);
    const { error } = await (id === null ? query : query.eq("id", id));
    if (error) setVersion((v) => v + 1);
  }

  return (
    <Context.Provider value={{
      ...data, markRead: (id) => void mark(id), markAll: () => void mark(null),
      loadMore: () => setLimit((n) => n + PAGE), retry: () => { setData((now) => ({ ...now, status: "loading" })); setVersion((v) => v + 1); },
    }}>
      {children}
    </Context.Provider>
  );
}

export function useNotifications() {
  const value = useContext(Context);
  if (!value) throw new Error("NotificationProvider is missing");
  return value;
}
