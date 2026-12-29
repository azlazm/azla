import { z } from "zod";
import type { MessageKey } from "@/lib/i18n/en";

export const sendResults: Record<string, MessageKey> = {
  chat_disabled: "chat.disabled", private_disabled: "chat.privateDisabled", rate_limited: "chat.tooFast",
  invalid_recipient: "chat.recipientGone", not_live: "meeting.ended",
};

export const reactions = ["👍", "👏", "❤️", "😂", "🎉"] as const;

export const messageSchema = z.object({
  meeting: z.uuid(),
  body: z.string().trim().min(1).max(2000),
  recipient: z.uuid().nullable(),
  kind: z.enum(["text", "reaction"]),
});

export type Message = {
  id: string; sender_id: string; sender_name: string; recipient_id: string | null; recipient_name: string | null;
  kind: "text" | "reaction"; body: string; created_at: string;
};
