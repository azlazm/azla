"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Track, type LocalVideoTrack } from "livekit-client";
import { useLocalParticipant } from "@livekit/components-react";

/** "none", "blur" or a background id. Kept on this device so the next meeting reuses it. */
export type Choice = { id: string; url?: string };
const KEY = "azla-background";

export function useBackground() {
  const { cameraTrack } = useLocalParticipant();
  const track = cameraTrack?.track?.source === Track.Source.Camera ? (cameraTrack.track as LocalVideoTrack) : undefined;
  const [choice, setChoice] = useState<Choice>({ id: "none" });
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const choose = useCallback((next: Choice) => {
    setFailed(false);
    setChoice(next);
    try { localStorage.setItem(KEY, next.id); } catch {}
  }, []);
  const saved = useCallback(() => {
    try { return localStorage.getItem(KEY) ?? "none"; } catch { return "none"; }
  }, []);

  useEffect(() => {
    if (!track) return;
    let stale = false;
    // One change at a time, so quick clicks cannot leave two processors behind.
    queue.current = queue.current.then(async () => {
      if (stale) return;
      setBusy(true);
      try {
        if (track.getProcessor()) await track.stopProcessor();
        if (choice.id !== "none" && (choice.id === "blur" || choice.url)) {
          // Loaded only when someone picks a background.
          const { BackgroundProcessor, supportsBackgroundProcessors } = await import("@livekit/track-processors");
          if (!supportsBackgroundProcessors()) throw new Error("unsupported");
          // "binary" keeps the person solid. The default blends by confidence, which makes faces see-through in dim light.
          await track.setProcessor(BackgroundProcessor(choice.id === "blur"
            ? { mode: "background-blur", blurRadius: 10, maskBlending: "binary" }
            : { mode: "virtual-background", imagePath: choice.url!, maskBlending: "binary" }));
        }
      } catch (error) {
        console.error("Background failed", error);
        setFailed(true);
      } finally {
        setBusy(false);
      }
    });
    return () => { stale = true; };
  }, [track, choice]);

  // A mirrored preview would show the text of a picture backwards to its owner.
  const picture = choice.id !== "none" && choice.id !== "blur";
  useEffect(() => {
    document.documentElement.toggleAttribute("data-virtual-bg", picture);
    return () => document.documentElement.removeAttribute("data-virtual-bg");
  }, [picture]);

  return { choice, choose, saved, failed, busy };
}
