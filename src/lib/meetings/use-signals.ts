"use client";

import { useCallback, useEffect, useRef } from "react";
import { ConnectionState, RoomEvent, type Room } from "livekit-client";
import { allowedSignal, createDeduper, parseSignal, topics, type Signal, type SignalBody } from "./signals";
import type { Role } from "./media";

/** Sends and receives the meeting's LiveKit data messages. Does nothing while video is not connected. */
export function useSignals(room: Room, meeting: string, roleOf: (identity: string) => Role | undefined, onSignal: (signal: Signal, sender: string, reply: (body: SignalBody, to?: string[]) => void) => void) {
  const handler = useRef(onSignal);
  const roles = useRef(roleOf);
  const seq = useRef(0);
  useEffect(() => { handler.current = onSignal; roles.current = roleOf; });

  /** Returns the message id. Reactions may be lost under bad networks; everything else is reliable. */
  const publish = useCallback((body: SignalBody, to?: string[]) => {
    const id = crypto.randomUUID();
    if (room.state !== ConnectionState.Connected) return id;
    seq.current = Math.max(seq.current + 1, Date.now());
    const data = new TextEncoder().encode(JSON.stringify({ ...body, v: 1, id, room: meeting, seq: seq.current }));
    const topic = body.type.endsWith("hand") || body.type === "clear_hands" || body.type === "ack" ? topics.hand : topics.room;
    room.localParticipant.publishData(data, { reliable: body.type !== "reaction", topic, destinationIdentities: to })
      .catch((error: unknown) => console.warn("signal not sent", error));
    return id;
  }, [room, meeting]);

  useEffect(() => {
    const fresh = createDeduper();
    const receive = (payload: Uint8Array, participant?: { identity: string }) => {
      if (!participant) return;
      const signal = parseSignal(payload, meeting);
      if (signal && allowedSignal(signal, participant.identity, roles.current(participant.identity)) && fresh(participant.identity, signal))
        handler.current(signal, participant.identity, publish);
    };
    room.on(RoomEvent.DataReceived, receive);
    return () => { room.off(RoomEvent.DataReceived, receive); };
  }, [room, meeting, publish]);

  return publish;
}
