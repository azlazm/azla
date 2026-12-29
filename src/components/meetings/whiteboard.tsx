"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

type Stroke = { id: number; points: number[] | null; color: string; width: number };
const W = 1600, H = 900;
const colors = ["#111111", "#dc2626", "#2563eb", "#16a34a", "#ffffff"];

function paint(ctx: CanvasRenderingContext2D, points: number[], color: string, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(points[0] * W, points[1] * H);
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i] * W, points[i + 1] * H);
  ctx.stroke();
}

export function Whiteboard({ meeting, moderator, canDraw }: { meeting: string; moderator: boolean; canDraw: boolean }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef<number[] | null>(null);
  const reload = useRef<() => void>(() => {});
  const [color, setColor] = useState(colors[0]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let live = false;
    let active = true, last = 0, loading = false, again = false;
    // Only rows newer than the last one drawn are fetched; a null row means "cleared".
    const load = async () => {
      if (loading) { again = true; return; }
      loading = true;
      do {
        again = false;
        const { data } = await supabase.from("meeting_strokes").select("id, points, color, width")
          .eq("meeting_id", meeting).gt("id", last).order("id").limit(500);
        const ctx = canvas.current?.getContext("2d");
        if (!active || !ctx || !data) break;
        for (const stroke of data as Stroke[]) {
          if (stroke.points) paint(ctx, stroke.points, stroke.color, stroke.width);
          else ctx.clearRect(0, 0, W, H);
          last = stroke.id;
        }
        if (data.length === 500) again = true;
      } while (again);
      loading = false;
    };
    reload.current = load;
    load();
    const channel = supabase.channel(`board-${meeting}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "meeting_strokes", filter: `meeting_id=eq.${meeting}` }, load)
      .subscribe((status) => { live = status === "SUBSCRIBED"; });
    let ticks = 0;
    const timer = setInterval(() => { if (!document.hidden && (!live || ++ticks % 3 === 0)) load(); }, 3000);
    return () => { active = false; clearInterval(timer); supabase.removeChannel(channel); };
  }, [meeting]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;
    return [clamp((e.clientX - box.left) / box.width), clamp((e.clientY - box.top) / box.height)];
  };
  const width = color === "#ffffff" ? 40 : 5;

  async function finish() {
    const points = current.current;
    current.current = null;
    if (!points) return;
    const { error } = await createClient().rpc("add_stroke", { p_meeting: meeting, p_points: points, p_color: color, p_width: width });
    setFailed(Boolean(error));
    reload.current();
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {canDraw ? colors.map((c) => (
          <button key={c} type="button" aria-label={c === "#ffffff" ? t("board.eraser") : `${t("board.color")} ${c}`} aria-pressed={color === c} onClick={() => setColor(c)}
            style={{ background: c }} className={`size-8 rounded-full border ${color === c ? "outline-2 outline-offset-2 outline-foreground" : "border-border"}`}>{c === "#ffffff" && <span className="text-xs text-black">⌫</span>}</button>
        )) : <p className="text-sm text-muted-foreground">{t("board.viewOnly")}</p>}
        {moderator && <Button type="button" variant="outline" onClick={async () => {
          if (!window.confirm(t("board.clearConfirm"))) return;
          const { error } = await createClient().rpc("clear_board", { p_meeting: meeting });
          setFailed(Boolean(error));
          reload.current();
        }}>{t("board.clear")}</Button>}
      </div>
      {failed && <p role="alert" className="text-sm text-red-500">{t("auth.failed")}</p>}
      <canvas ref={canvas} width={W} height={H} aria-label={t("tools.board")} className={`aspect-video w-full rounded-2xl border border-border bg-white ${canDraw ? "touch-none cursor-crosshair" : ""}`}
        onPointerDown={(e) => { if (!canDraw) return; e.currentTarget.setPointerCapture(e.pointerId); current.current = point(e); }}
        onPointerMove={(e) => {
          const points = current.current;
          const ctx = e.currentTarget.getContext("2d");
          if (!points || !ctx) return;
          points.push(...point(e));
          paint(ctx, points.slice(-4), color, width);
          // Long lines are sent in pieces to stay under the server limit.
          if (points.length >= 600) { const rest = points.slice(-2); finish(); current.current = rest; }
        }}
        onPointerUp={finish} onPointerCancel={finish} />
    </div>
  );
}
