"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { HMSReactiveStore } from "@100mslive/hms-video-store";

export type HmsPeer = { id: string; userId: string; name: string; isLocal: boolean; video?: string; screen?: string };
export type HmsSnapshot = {
  connected: boolean; reconnecting: boolean; mic: boolean; camera: boolean; screen: boolean; audioBlocked: boolean;
  speaker?: string; peers: HmsPeer[];
};
type Session = { actions: ReturnType<HMSReactiveStore["getActions"]>; stop: () => void };

/**
 * A 100ms call. The SDK is downloaded only when a meeting actually uses it, so
 * LiveKit meetings are not affected. `snapshot` is null while there is no call.
 */
export function useHms() {
  const [snapshot, setSnapshot] = useState<HmsSnapshot | null>(null);
  const session = useRef<Session | null>(null);

  const leave = useCallback(async () => {
    const current = session.current;
    if (!current) return;
    session.current = null;
    current.stop();
    setSnapshot(null);
    await current.actions.leave().catch(() => {});
  }, []);
  useEffect(() => () => { void leave(); }, [leave]);

  const join = useCallback(async (token: string, userName: string, on: { mic: boolean; camera: boolean }) => {
    await leave();
    const sdk = await import("@100mslive/hms-video-store");
    const hms = new sdk.HMSReactiveStore();
    const store = hms.getStore();
    const actions = hms.getActions();

    await new Promise<void>((resolve, reject) => {
      let was = false;
      let tried = false;
      let audioBlocked = false;
      const timer = setTimeout(() => fail(), 20000);
      const fail = () => { void leave(); reject(new Error("100ms join failed")); };
      const read = () => {
        const state = String(store.getState(sdk.selectRoomState));
        if (state === "Connecting") tried = true;
        if (state === "Failed" || (tried && !was && state === "Disconnected")) { clearTimeout(timer); fail(); return; }
        if (state === "Connected") { was = true; clearTimeout(timer); resolve(); }
        // Ended by the host, removed, or given up reconnecting.
        if (was && state === "Disconnected") { void leave(); return; }
        if (!was) return;
        const sharer = store.getState(sdk.selectPeerScreenSharing);
        const shared = sharer ? store.getState(sdk.selectScreenShareByPeerID(sharer.id)) : undefined;
        setSnapshot({
          connected: state === "Connected",
          reconnecting: state === "Reconnecting",
          mic: store.getState(sdk.selectIsLocalAudioEnabled),
          camera: store.getState(sdk.selectIsLocalVideoEnabled),
          screen: store.getState(sdk.selectIsLocalScreenShared),
          audioBlocked,
          speaker: store.getState(sdk.selectDominantSpeaker)?.id,
          peers: store.getState(sdk.selectPeers).map((peer) => ({
            id: peer.id, userId: peer.customerUserId ?? peer.id, name: peer.name, isLocal: peer.isLocal,
            video: peer.videoTrack && store.getState(sdk.selectVideoTrackByID(peer.videoTrack))?.enabled ? peer.videoTrack : undefined,
            screen: peer.id === sharer?.id ? shared?.id : undefined,
          })),
        });
      };
      const unsubscribe = store.subscribe(read);
      const unlisten = hms.getNotifications().onNotification((notification) => {
        const error = String(notification.type) === "ERROR" ? (notification.data as unknown as { code?: number; isTerminal?: boolean }) : null;
        if (error?.code === 3008) { audioBlocked = true; read(); }
        else if (error?.isTerminal && !was) { clearTimeout(timer); fail(); }
      });
      session.current = { actions, stop: () => { clearTimeout(timer); unsubscribe(); unlisten?.(); } };
      actions.join({ userName, authToken: token, settings: { isAudioMuted: !on.mic, isVideoMuted: !on.camera }, rememberDeviceSelection: true })
        .catch(() => { clearTimeout(timer); fail(); });
    });
  }, [leave]);

  const actions = () => session.current?.actions;
  return {
    snapshot, join, leave,
    setMic: async (on: boolean) => { await actions()?.setLocalAudioEnabled(on); },
    setCamera: async (on: boolean) => { await actions()?.setLocalVideoEnabled(on); },
    setScreen: async (on: boolean) => { await actions()?.setScreenShareEnabled(on); },
    attach: (track: string, element: HTMLVideoElement) => {
      const current = session.current;
      void current?.actions.attachVideo(track, element).catch(() => {});
      return () => { void current?.actions.detachVideo(track, element).catch(() => {}); };
    },
    unblockAudio: async () => {
      await actions()?.unblockAudio().catch(() => {});
      setSnapshot((now) => now && { ...now, audioBlocked: false });
    },
  };
}
