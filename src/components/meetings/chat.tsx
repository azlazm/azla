"use client";

import { formatTime } from "@/lib/time";
import { useEffect, useRef, useState, useTransition } from "react";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/en";
import { messageSchema, sendResults, type Message } from "@/lib/meetings/chat";
import type { Person } from "@/lib/meetings/types";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

type Props = { meeting: string; userId: string; people: Person[]; canChat: boolean; canPrivate: boolean; ping: number; onCount: (count: number) => void; onSent: (to: string | null) => void };

/** Loads messages the database lets this user see; Realtime gives speed, polling is the fallback. */
function useMessages(meeting: string) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [failed, setFailed] = useState(false);
  const reload = useRef<() => void>(() => {});
  useEffect(() => {
    const supabase = createClient();
    let live = false;
    let active = true;
    let latest = 0;
    const load = async () => {
      const request = ++latest;
      const { data, error } = await supabase.from("meeting_messages")
        .select("id, sender_id, sender_name, recipient_id, recipient_name, kind, body, created_at")
        .eq("meeting_id", meeting).order("created_at", { ascending: false }).limit(200);
      if (!active || request !== latest) return;
      setFailed(Boolean(error));
      if (data) setMessages((data as Message[]).reverse());
    };
    reload.current = load;
    load();
    const channel = supabase.channel(`chat-${meeting}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "meeting_messages", filter: `meeting_id=eq.${meeting}` }, load)
      .subscribe((status) => { live = status === "SUBSCRIBED"; });
    let ticks = 0;
    const timer = setInterval(() => { if (!document.hidden && (!live || ++ticks % 3 === 0)) load(); }, 5000);
    return () => { active = false; clearInterval(timer); supabase.removeChannel(channel); };
  }, [meeting]);
  return { messages, failed, reload };
}

/** Goes straight to the database, which checks permission and rate limits. One hop less than through the web server. */
async function deliver(meeting: string, body: string, recipient: string | null, kind: "text"): Promise<MessageKey | null> {
  const input = messageSchema.safeParse({ meeting, body, recipient, kind });
  if (!input.success) return "auth.invalid";
  const v = input.data;
  const { data, error } = await createClient().rpc("send_message", { p_meeting: v.meeting, p_body: v.body, p_recipient: v.recipient, p_kind: v.kind });
  if (error) return "auth.failed";
  return data === "sent" ? null : (sendResults[data as string] ?? "auth.failed");
}

export function Chat({ meeting, userId, people, canChat, canPrivate, ping, onCount, onSent }: Props) {
  const { t, locale } = useI18n();
  const { messages, failed, reload } = useMessages(meeting);
  const [body, setBody] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  const list = useRef<HTMLUListElement>(null);
  const others = people.filter((p) => p.status === "admitted" && p.user_id !== userId);
  const recipient = canPrivate && others.some((p) => p.user_id === to) ? to : "";
  const lastId = messages.at(-1)?.id;
  // A LiveKit message says there is something new.
  useEffect(() => { if (ping) reload.current(); }, [ping, reload]);
  useEffect(() => { onCount(messages.length); }, [messages.length, onCount]);

  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [lastId]);

  const send = (text: string) => start(async () => {
    const target = recipient || null;
    const problem = await deliver(meeting, text, target, "text");
    setError(problem);
    if (!problem) { setBody(""); onSent(target); }
    reload.current();
  });

  return (
    <section aria-label={t("chat.title")} className="flex h-full min-h-0 flex-col gap-2">
      <ul ref={list} aria-live="polite" className="min-h-0 flex-1 space-y-2 overflow-y-auto text-sm">
        {messages.length === 0 && <li className="text-muted-foreground">{t("chat.empty")}</li>}
        {messages.map((m) => (
          <li key={m.id}>
            <p className="text-xs text-muted-foreground">
              <span className="font-medium">{m.sender_id === userId ? t("chat.you") : m.sender_name}</span>
              {m.recipient_id && <> → {m.recipient_id === userId ? t("chat.you") : m.recipient_name} ({t("chat.private")})</>}
              {" · "}{formatTime(m.created_at, locale)}
            </p>
            <p className={`whitespace-pre-wrap break-words ${m.kind === "reaction" ? "text-2xl" : ""}`}>{m.body}</p>
          </li>
        ))}
      </ul>
      {(error || failed) && <p role="alert" className="text-sm text-red-500">{t(error ?? "auth.failed")}</p>}
      {!canChat ? <p className="text-sm text-muted-foreground">{t("chat.disabled")}</p> : (
        <>
          <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) send(body); }}>
            {canPrivate && (
              <select value={recipient} onChange={(e) => setTo(e.target.value)} aria-label={t("chat.to")} className="h-9 rounded-xl border border-border bg-background px-2 text-sm">
                <option value="">{t("chat.everyone")}</option>
                {others.map((p) => <option key={p.user_id} value={p.user_id}>{p.display_name}</option>)}
              </select>
            )}
            <div className="flex gap-2">
              <input value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} aria-label={t("chat.placeholder")} placeholder={t("chat.placeholder")}
                className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-base md:text-sm" />
              <Button type="submit" disabled={pending || !body.trim()}>{t("chat.send")}</Button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
