"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { videoRequest } from "@/lib/video/use-backup";

// The parts of the Digital Samba SDK used here.
type Control = {
  on(event: "userJoined", listener: (event: { data?: { type?: string } }) => void): void;
  load(): void;
  leaveSession(): void;
};

/** The backup video room, shown inside the meeting page. */
export function BackupStage({ code, mic, camera }: { code: string; mic: boolean; camera: boolean }) {
  const { t, locale } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // What to start with, read once: changing it later must not reload the room.
  const start = useRef({ mic, camera, locale });

  useEffect(() => {
    let gone = false;
    let control: Control | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const frame = document.createElement("iframe");
    frame.allow = "camera; microphone; display-capture; autoplay; fullscreen";
    frame.title = "video";
    frame.className = "size-full border-0";

    const load = async () => {
      try {
        const data = await videoRequest(code, "token");
        if (gone) return;
        if (!data?.link) throw new Error("no link");
        const { default: Samba } = await import("@digitalsamba/embedded-sdk");
        if (gone) return;
        box.current?.replaceChildren(frame);
        control = (Samba as unknown as { createControl(options: object): Control }).createControl({
          url: data.link,
          frame,
          roomSettings: { joinScreenEnabled: false, audioEnabled: start.current.mic, videoEnabled: start.current.camera, appLanguage: start.current.locale },
        });
        control.on("userJoined", (event) => {
          if (event.data?.type !== "local" || gone) return;
          setReady(true);
          void videoRequest(code, "joined");
        });
        control.load();
      } catch {
        if (!gone) timer = setTimeout(load, 8000);
      }
    };
    void load();
    return () => {
      gone = true;
      clearTimeout(timer);
      try { control?.leaveSession(); } catch { /* not connected yet */ }
      frame.remove();
    };
  }, [code]);

  return (
    <div className="relative h-full">
      <div ref={box} className="size-full" />
      {!ready && <p role="status" className="pointer-events-none absolute inset-x-0 top-3 text-center text-sm">{t("video.optimizing")}</p>}
    </div>
  );
}
