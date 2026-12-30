import { z } from "zod";
import type { Role } from "./media";

/** Small real-time messages sent through LiveKit. The database stays the source of truth. */
export const topics = { hand: "azla.raise_hand.v1", room: "azla.room.v1", caption: "azla.caption.v1" } as const;
export const liveReactions = ["👍", "❤️", "😂", "👏", "🎉", "😮", "😢", "🔥", "🙌", "❤️‍🔥"] as const;

const base = { v: z.literal(1), id: z.string().min(1).max(64), room: z.uuid(), seq: z.number().int().nonnegative() };
export const signalSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("raise_hand") }),
  z.object({ ...base, type: z.literal("lower_hand"), target: z.uuid() }),
  z.object({ ...base, type: z.literal("clear_hands") }),
  z.object({ ...base, type: z.literal("ack"), ref: z.string().max(64) }),
  z.object({ ...base, type: z.literal("chat") }),
  z.object({ ...base, type: z.literal("refresh") }),
  z.object({ ...base, type: z.literal("reaction"), emoji: z.enum(liveReactions) }),
  // Someone switched captions on or off, so speakers know whether anyone is reading.
  z.object({ ...base, type: z.literal("captions_wanted"), on: z.boolean() }),
  z.object({ ...base, type: z.literal("caption"), text: z.string().min(1).max(240), final: z.boolean() }),
]);
export type Signal = z.infer<typeof signalSchema>;
type Body<T> = T extends unknown ? Omit<T, "v" | "id" | "room" | "seq"> : never;
export type SignalBody = Body<Signal>;

export function parseSignal(payload: Uint8Array, room: string): Signal | null {
  if (payload.byteLength > 1000) return null;
  try {
    const result = signalSchema.safeParse(JSON.parse(new TextDecoder().decode(payload)));
    return result.success && result.data.room === room ? result.data : null;
  } catch {
    return null;
  }
}

/** `sender` comes from LiveKit and `role` from the server's list, never from the message itself. */
export function allowedSignal(signal: Signal, sender: string, role: Role | undefined): boolean {
  if (!role) return false;
  const moderator = role !== "participant";
  if (signal.type === "clear_hands" || signal.type === "refresh") return moderator;
  if (signal.type === "lower_hand") return moderator || signal.target === sender;
  return true;
}

/** Drops repeats and messages older than one already handled from the same sender and kind. */
export function createDeduper() {
  const last = new Map<string, number>();
  return (sender: string, signal: Signal) => {
    const key = `${sender}:${signal.type === "lower_hand" || signal.type === "raise_hand" ? "hand" : signal.type}`;
    if (signal.type !== "ack" && signal.seq <= (last.get(key) ?? -1)) return false;
    last.set(key, signal.seq);
    return true;
  };
}
