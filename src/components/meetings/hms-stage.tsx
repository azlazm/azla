"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { handRank, type Hand } from "@/lib/meetings/hands";
import type { useHms } from "@/lib/video/use-hms";

type Hms = ReturnType<typeof useHms>;

/** The video stage for a 100ms call, laid out like the LiveKit one. */
export function HmsStage({ hms, hands }: { hms: Hms; hands: Hand[] }) {
  const { t } = useI18n();
  const [pinned, setPinned] = useState<string | null>(null);
  const call = hms.snapshot;
  if (!call) return null;
  const tiles = call.peers.flatMap((peer) => [
    { key: peer.id, peer, track: peer.video, screen: false },
    ...(peer.screen ? [{ key: `${peer.id}:screen`, peer, track: peer.screen, screen: true }] : []),
  ]);
  const focus = tiles.find((tile) => tile.key === pinned) ?? tiles.find((tile) => tile.screen);
  const cols = focus ? 4 : tiles.length <= 1 ? 1 : tiles.length <= 4 ? 2 : tiles.length <= 9 ? 3 : 4;
  const rows = Math.min(3, Math.max(1, Math.ceil(tiles.length / cols)));

  return (
    <>
      <div className="az-stage" data-focus={focus ? "" : undefined} data-count={tiles.length} style={{ "--cols": cols, "--rows": rows } as CSSProperties}>
        {tiles.map((tile) => {
          const rank = tile.screen ? -1 : handRank(hands, tile.peer.userId);
          const focused = tile.key === focus?.key;
          return (
            <div key={tile.key} data-focused={focused ? "" : undefined} style={{ order: focused ? -1 : rank >= 0 ? rank : 1000 }}
              className={rank >= 0 ? "rounded-xl outline outline-4 -outline-offset-4 outline-amber-400" : undefined}>
              <button type="button" onClick={() => setPinned(focused && pinned ? null : tile.key)}
                className={`relative grid size-full min-h-0 place-items-center overflow-hidden rounded-xl bg-neutral-900 ${call.speaker === tile.peer.id && !tile.screen ? "ring-2 ring-inset ring-green-500" : ""}`}>
                {tile.track
                  ? <Video hms={hms} track={tile.track} className={`absolute inset-0 size-full ${tile.screen ? "object-contain" : "object-cover"} ${tile.peer.isLocal && !tile.screen ? "-scale-x-100" : ""}`} />
                  : <span aria-hidden className="grid size-16 place-items-center rounded-full bg-neutral-700 text-2xl font-semibold">{tile.peer.name.trim().charAt(0).toUpperCase()}</span>}
                <span dir="auto" className="absolute bottom-1 start-1 max-w-[90%] truncate rounded bg-black/60 px-2 py-0.5 text-xs">{tile.peer.name}</span>
              </button>
              {rank >= 0 && (
                <span role="img" aria-label={t("chat.handRaised")} className="az-hand pointer-events-none absolute start-2 top-2 z-10 flex items-center gap-1 rounded-full bg-amber-400 px-3 py-1 text-3xl font-bold text-black shadow-lg">
                  ✋<span className="text-base">{rank + 1}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>
      {hands.length > 0 && <span className="pointer-events-none absolute end-3 top-3 z-10 rounded-full bg-amber-400 px-3 py-1 text-sm font-bold text-black">✋ {hands.length}</span>}
      {call.audioBlocked && (
        <button type="button" onClick={() => void hms.unblockAudio()} className="absolute inset-x-0 bottom-3 z-30 mx-auto w-fit rounded-full bg-white px-5 py-3 font-semibold text-black">{t("call.startAudio")}</button>
      )}
    </>
  );
}

function Video({ hms, track, className }: { hms: Hms; track: string; className: string }) {
  const element = useRef<HTMLVideoElement>(null);
  const attach = useRef(hms.attach);
  useEffect(() => { attach.current = hms.attach; });
  useEffect(() => (element.current ? attach.current(track, element.current) : undefined), [track]);
  return <video ref={element} autoPlay muted playsInline className={className} />;
}
