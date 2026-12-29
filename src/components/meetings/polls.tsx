"use client";

import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

type Poll = { id: string; question: string; options: string[]; is_open: boolean; mine: number | null; counts: number[] | null };
const input = "h-10 rounded-xl border border-border bg-background px-3 text-sm";

export function Polls({ meeting, moderator }: { meeting: string; moderator: boolean }) {
  const { t } = useI18n();
  const [polls, setPolls] = useState<Poll[]>([]);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const fetchPolls = useCallback(async () => {
    const { data, error } = await createClient().rpc("poll_results", { p_meeting: meeting });
    return error ? null : (data as Poll[]);
  }, [meeting]);

  useEffect(() => {
    let active = true;
    const load = () => fetchPolls().then((data) => { if (active && data) setPolls(data); });
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 8000);
    return () => { active = false; clearInterval(timer); };
  }, [fetchPolls]);

  async function run(name: string, args: Record<string, unknown>) {
    setBusy(true);
    const { error } = await createClient().rpc(name, args);
    setFailed(Boolean(error));
    const data = await fetchPolls();
    if (data) setPolls(data);
    setBusy(false);
    return !error;
  }

  const filled = options.filter((o) => o.trim()).length;
  return (
    <div className="grid gap-4">
      {failed && <p role="alert" className="text-sm text-red-500">{t("auth.failed")}</p>}
      {moderator && (
        <form className="grid max-w-md gap-2" onSubmit={async (e) => {
          e.preventDefault();
          if (await run("create_poll", { p_meeting: meeting, p_question: question, p_options: options })) { setQuestion(""); setOptions(["", ""]); }
        }}>
          <input className={input} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} required placeholder={t("poll.question")} aria-label={t("poll.question")} />
          {options.map((value, i) => (
            <input key={i} className={input} value={value} maxLength={120} placeholder={`${t("poll.option")} ${i + 1}`} aria-label={`${t("poll.option")} ${i + 1}`}
              onChange={(e) => setOptions(options.map((o, n) => (n === i ? e.target.value : o)))} />
          ))}
          <div className="flex gap-2">
            {options.length < 6 && <Button type="button" variant="outline" onClick={() => setOptions([...options, ""])}>{t("poll.addOption")}</Button>}
            <Button type="submit" disabled={busy || !question.trim() || filled < 2}>{t("poll.create")}</Button>
          </div>
        </form>
      )}
      {polls.length === 0 && <p className="text-sm text-muted-foreground">{t("poll.empty")}</p>}
      {polls.map((poll) => {
        const total = poll.counts?.reduce((a, b) => a + b, 0) ?? 0;
        return (
          <article key={poll.id} className="grid gap-2 rounded-2xl border border-border p-4">
            <h3 className="font-semibold">{poll.question}</h3>
            <p className="text-xs text-muted-foreground">{t(poll.is_open ? "poll.open" : "poll.closed")}{poll.counts && ` · ${total} ${t("poll.votes")}`}</p>
            {poll.options.map((option, i) => (
              <button key={i} type="button" disabled={busy || !poll.is_open} aria-pressed={poll.mine === i} onClick={() => run("vote_poll", { p_poll: poll.id, p_choice: i })}
                className={`flex justify-between gap-3 rounded-xl border px-3 py-2 text-start text-sm ${poll.mine === i ? "border-foreground font-semibold" : "border-border"}`}>
                <span>{poll.mine === i && "✓ "}{option}</span>
                {poll.counts && <span>{poll.counts[i]} ({total ? Math.round((poll.counts[i] / total) * 100) : 0}%)</span>}
              </button>
            ))}
            {moderator && poll.is_open && <Button type="button" variant="outline" className="justify-self-start" disabled={busy} onClick={() => run("close_poll", { p_poll: poll.id })}>{t("poll.close")}</Button>}
          </article>
        );
      })}
    </div>
  );
}
