import { z } from "zod";

/** Accepts a bare code or a full invitation link. */
export function parseCode(input: string) {
  const last = input.trim().toLowerCase().split(/[?#]/)[0].replace(/\/+$/, "").split("/").pop() ?? "";
  return /^([a-z]{3}-[a-z]{4}-[a-z]{3}|[0-9]{10})$/.test(last) ? last : null;
}

export const createSchema = z.object({
  title: z.string().trim().min(1).max(120),
  password: z.union([z.literal(""), z.string().min(4).max(64)]).default(""),
  waitingRoom: z.string().optional().transform((v) => v !== undefined),
  startsAt: z.iso.datetime().optional(),
  duration: z.coerce.number().int().min(5).max(1440).default(60),
  timezone: z.string().max(64).default("Asia/Makassar"),
});

export const manageActions = ["admit", "reject", "remove", "cohost", "uncohost", "transfer"] as const;
export const settingKeys = ["locked", "waiting_room", "allow_screen_share", "allow_chat", "allow_private_chat", "allow_unmute", "allow_whiteboard", "webinar"] as const;
export type ManageAction = (typeof manageActions)[number];
export type SettingKey = (typeof settingKeys)[number];
