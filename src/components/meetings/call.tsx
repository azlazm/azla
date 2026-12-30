"use client";

import { useState, type CSSProperties } from "react";
import { ParticipantTile, isTrackReference, useSpeakingParticipants, useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import { useI18n } from "@/lib/i18n/provider";
import { handRank, type Hand } from "@/lib/meetings/hands";
import { ScreenZoom } from "./screen-zoom";

export type Floating = { key: string; emoji: string; name: string; left: number };
type Props = { webinar: boolean; speakerView: boolean; hands: Hand[]; floating: Floating[] };

export function FloatingReactions({ floating }: { floating: Floating[] }) {
  return (
    <div aria-live="polite" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {floating.map((f) => (
        <span key={f.key} className="az-float absolute bottom-4 grid justify-items-center text-4xl" style={{ left: `${f.left}%` }}>
          {f.emoji}<span className="rounded-full bg-black/70 px-2 text-xs text-white">{f.name}</span>
        </span>
      ))}
    </div>
  );
}

/** The video stage. Tiles are never re-created; only their order and size change. */
export function Stage({ webinar, speakerView, hands, floating }: Props) {
  const { t } = useI18n();
  const all = useTracks(
    [{ source: Track.Source.Camera, withPlaceholder: true }, { source: Track.Source.ScreenShare, withPlaceholder: false }],
    { onlySubscribed: false },
  );
  const [pinned, setPinned] = useState<string | null>(null);
  const [lastSpeaker, setLastSpeaker] = useState<string | null>(null);
  const speaking = useSpeakingParticipants();
  const loudest = speaking.find((p) => !p.isLocal)?.identity;
  // Stays on the last speaker during silence instead of jumping back.
  if (loudest && loudest !== lastSpeaker) setLastSpeaker(loudest);

  const id = (track: (typeof all)[number]) => `${track.participant.identity}:${track.source}`;
  // In a webinar, viewers get no empty tile unless their hand is up. The list order stays fixed so videos are not moved.
  const tracks = all
    .filter((track) => !webinar || isTrackReference(track) || track.participant.permissions?.canPublish || handRank(hands, track.participant.identity) >= 0)
    .sort((a, b) => (a.participant.joinedAt?.getTime() ?? 0) - (b.participant.joinedAt?.getTime() ?? 0) || id(a).localeCompare(id(b)));
  const screen = tracks.find((track) => track.source === Track.Source.ScreenShare);
  const chosen = tracks.find((track) => id(track) === pinned);
  const speaker = tracks.find((track) => track.participant.identity === lastSpeaker);
  const focus = chosen ?? screen ?? (speakerView ? speaker ?? tracks.find((track) => !track.participant.isLocal) ?? tracks[0] : undefined);
  const cols = focus ? 4 : tracks.length <= 1 ? 1 : tracks.length <= 4 ? 2 : tracks.length <= 9 ? 3 : 4;
  const rows = Math.min(3, Math.max(1, Math.ceil(tracks.length / cols)));

  return (
    <>
      <div className="az-stage" data-focus={focus ? "" : undefined} data-count={tracks.length} style={{ "--cols": cols, "--rows": rows } as CSSProperties}>
        {tracks.map((track) => {
          const rank = track.source === Track.Source.Camera ? handRank(hands, track.participant.identity) : -1;
          const focused = track === focus;
          const shared = track.source === Track.Source.ScreenShare;
          // Beside a shared screen, your own video stays first so it is never scrolled out of sight.
          const own = focus?.source === Track.Source.ScreenShare && track.participant.isLocal && track.source === Track.Source.Camera;
          const tile = <ParticipantTile trackRef={track} onParticipantClick={shared && focused ? undefined : () => setPinned(focused && chosen ? null : id(track))} />;
          return (
            <div key={id(track)} data-focused={focused ? "" : undefined} style={{ order: focused ? -2 : own ? -1 : rank >= 0 ? rank : 1000 }}
              className={rank >= 0 ? "rounded-xl outline outline-4 -outline-offset-4 outline-amber-400" : undefined}>
              {shared ? <ScreenZoom controls={focused}>{tile}</ScreenZoom> : tile}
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
      <FloatingReactions floating={floating} />
    </>
  );
}
