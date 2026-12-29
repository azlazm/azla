export const appealLimits = { subjectMin: 3, subjectMax: 120, messageMin: 20, messageMax: 4000, fileBytes: 5 * 1024 * 1024 };
export const appealFileTypes: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "application/pdf": "pdf" };
export const appealStatuses = ["pending", "under_review", "approved", "rejected"] as const;
export type AppealStatus = (typeof appealStatuses)[number];
export type AccountState = "active" | "under_review" | "suspended" | "banned" | "deleted";

export type Appeal = {
  id: number; subject: string; message: string; status: AppealStatus; admin_response: string | null;
  reviewed_at: string | null; created_at: string; has_attachment: boolean;
};
export type AccountStatus = {
  state: AccountState; reason: string | null; until: string | null; since: string | null; can_appeal: boolean; appeals: Appeal[];
};

/** These states close everything except the status page. */
export const isRestricted = (state: AccountState) => state === "suspended" || state === "banned" || state === "deleted";

export const validAttachment = (file: { type: string; size: number }) =>
  Object.hasOwn(appealFileTypes, file.type) && file.size > 0 && file.size <= appealLimits.fileBytes;

/** Attachments live in the owner's folder under a random name. */
export const isOwnAttachment = (path: string, userId: string) =>
  path.startsWith(`${userId}/`) && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(png|jpg|webp|pdf)$/.test(path);
