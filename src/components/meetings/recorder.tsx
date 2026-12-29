"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { sendMessage } from "@/lib/meetings/actions";
import { download } from "@/lib/meetings/files";
import { Button } from "@/components/ui/button";

const subscribe = () => () => {};

/** Records a tab or screen to a file on this device. Nothing is uploaded. */
export function Recorder({ meeting }: { meeting: string }) {
  const { t } = useI18n();
  const supported = useSyncExternalStore(subscribe, () => Boolean(navigator.mediaDevices?.getDisplayMedia) && "MediaRecorder" in window, () => false);
  const [recording, setRecording] = useState(false);
  const [failed, setFailed] = useState(false);
  const stop = useRef<() => void>(() => {});

  useEffect(() => () => stop.current(), []);

  async function start() {
    setFailed(false);
    const streams: MediaStream[] = [];
    let audio: AudioContext | undefined;
    const release = () => { streams.forEach((s) => s.getTracks().forEach((track) => track.stop())); audio?.close(); };
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      streams.push(screen);
      // Your own microphone is not part of tab audio, so mix it in.
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
      if (mic) streams.push(mic);
      audio = new AudioContext();
      const mix = audio.createMediaStreamDestination();
      for (const stream of streams) if (stream.getAudioTracks().length) audio.createMediaStreamSource(stream).connect(mix);
      const recorder = new MediaRecorder(new MediaStream([...screen.getVideoTracks(), ...mix.stream.getAudioTracks()]));
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        release();
        setRecording(false);
        const type = recorder.mimeType || "video/webm";
        download(`azla-${new Date().toISOString().slice(0, 16).replace(":", "-")}.${type.includes("mp4") ? "mp4" : "webm"}`, new Blob(chunks, { type }));
        sendMessage(meeting, t("record.stoppedNotice"), null, "text");
      };
      stop.current = () => { if (recorder.state !== "inactive") recorder.stop(); };
      screen.getVideoTracks()[0].onended = () => stop.current();
      // Tell everyone before recording starts; do not record if they cannot be told.
      if (await sendMessage(meeting, t("record.startedNotice"), null, "text")) throw new Error("notice failed");
      recorder.start(1000);
      setRecording(true);
    } catch {
      release();
      setFailed(true);
    }
  }

  return (
    <div className="grid justify-items-start gap-2">
      {!supported && <p className="text-sm text-muted-foreground">{t("record.unsupported")}</p>}
      <Button type="button" variant="outline" disabled={!supported} onClick={() => (recording ? stop.current() : start())}>
        {recording ? "⏹ " : "⏺ "}{t(recording ? "record.stop" : "record.start")}
      </Button>
      {failed && <p role="alert" className="text-sm text-red-500">{t("record.failed")}</p>}
      <p className="text-xs text-muted-foreground">{t("record.hint")}</p>
    </div>
  );
}
