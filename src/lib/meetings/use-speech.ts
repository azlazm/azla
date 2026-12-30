"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { trimCaption } from "./captions";

// The parts of the browser's speech recognition that are used here.
type Result = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<Result> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; abort(): void;
};

function recognition(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}
const never = () => () => {};

/**
 * Turns this person's own speech into text while `active`. Nothing is made up: without a working
 * recognition service there are no words, and `failed` says why.
 */
export function useSpeech(active: boolean, language: string, onText: (text: string, final: boolean) => void) {
  const supported = useSyncExternalStore(never, () => !!recognition(), () => false);
  const [problem, setProblem] = useState<{ language: string; code: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const handler = useRef(onText);
  useEffect(() => { handler.current = onText; });
  const failed = problem?.language === language ? problem.code : null;

  useEffect(() => {
    const Engine = recognition();
    if (!active || !Engine) return;
    let stopped = false;
    let engine: Recognition | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let quick = 0;
    const run = () => {
      const began = Date.now();
      engine = new Engine();
      engine.lang = language;
      engine.continuous = true;
      engine.interimResults = true;
      engine.onresult = (event) => {
        if (stopped) return;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = trimCaption(result[0].transcript);
          if (text) handler.current(text, result.isFinal);
        }
      };
      engine.onerror = ({ error }) => {
        // Silence and our own stop are normal.
        if (error === "no-speech" || error === "aborted") return;
        stopped = true;
        setProblem({ language, code: error });
      };
      engine.onend = () => {
        if (stopped) return;
        // Browsers end a session after a pause. Stop trying if it ends at once again and again.
        quick = Date.now() - began < 1000 ? quick + 1 : 0;
        if (quick >= 5) return setProblem({ language, code: "unavailable" });
        timer = setTimeout(run, 300);
      };
      try { engine.start(); } catch { setProblem({ language, code: "unavailable" }); }
    };
    timer = setTimeout(run, 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
      // Abort, not stop: words still being processed when the microphone is muted are dropped.
      engine?.abort();
    };
  }, [active, language, attempt]);

  const retry = () => { setProblem(null); setAttempt((n) => n + 1); };
  return { supported, failed, retry };
}
