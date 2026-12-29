export type Stats = {
  users: number; active_30d: number; live: number; ended: number; scheduled: number; participants: number;
  failed_logins_24h: number; suspended: number; deleted: number; premium: number; signups: { day: string; count: number }[];
};
export type AuditRow = {
  id: number; at: string; actor_id: string | null; actor_role: string | null; action: string;
  target: string | null; result: "success" | "failure"; ip: string | null;
};
export const auditActions = [
  "admin_login", "admin_login_failed", "admin_mfa_enrolled", "admin_mfa_failed", "role_change",
  "account_under_review", "account_suspended", "account_banned", "account_reactivated", "account_soft_deleted", "account_deleted", "premium_granted", "premium_revoked", "plan_updated", "qris_updated", "payment_approved", "payment_rejected", "capacity_updated", "meeting_deleted", "meeting_force_ended", "meeting_cancelled", "announcement_published", "report_reviewed", "report_exported", "appeal_under_review", "appeal_approved", "appeal_rejected", "maintenance_enabled", "maintenance_disabled", "maintenance_updated", "video_settings_updated",
] as const;

export const accountStates = ["active", "under_review", "suspended", "banned", "deleted"] as const;
export const assignableRoles = ["user", "moderator", "admin", "super_admin"] as const;
export type AccountState = (typeof accountStates)[number];
export type UserRow = {
  id: string; email: string; display_name: string; created_at: string; last_sign_in_at: string | null;
  state: AccountState; role: string; flagged: boolean;
};
export type UserDetail = Omit<UserRow, "flagged"> & {
  confirmed: boolean; reason: string | null; until: string | null; hosted: number; joined: number;
  join_failures_24h: number; meetings_24h: number;
  history: { id: number; at: string; state: AccountState; reason: string; until: string | null }[];
};

export const meetingStatuses = ["live", "scheduled", "ended", "cancelled"] as const;
export const meetingSorts = ["newest", "oldest", "start", "status"] as const;
export type MeetingStatus = (typeof meetingStatuses)[number];
export type AdminMeeting = {
  id: string; title: string; code: string; status: MeetingStatus; waiting_room: boolean; host: string; host_email: string | null;
  created_at: string; started_at: string | null; ended_at: string | null; starts_at: string | null;
};
export type AdminMeetingRow = AdminMeeting & { participants: number };
export type AdminMeetingDetail = AdminMeeting & {
  locked: boolean;
  people: { user_id: string; name: string; role: "host" | "cohost" | "participant"; status: "waiting" | "admitted" | "rejected" | "removed"; joined_at: string | null; left_at: string | null }[];
};
export const reportStatuses = ["pending", "resolved", "dismissed"] as const;
export type ReportStatus = (typeof reportStatuses)[number];
export type UserReport = {
  id: number; reason: "spam" | "harassment" | "inappropriate" | "impersonation" | "other"; description: string; status: ReportStatus;
  admin_notes: string | null; reviewed_at: string | null; created_at: string; meeting_id: string | null; meeting: string | null;
  reported_user_id: string | null; reporter: string | null; reported: string | null; reviewer: string | null;
};
export const periods = ["day", "week", "month"] as const;
export type Period = (typeof periods)[number];
export type Analytics = {
  tz: string; period: Period; currency: string; users: number; premium: number; approved: number; revenue: { currency: string; amount: number }[];
  today: number; week: number; month: number; series: { from: string; meetings: number; users: number; premium: number; revenue: number }[];
};
export type Announcement = { id: number; title: string; message: string; audience: "all" | "premium"; recipients: number; created_at: string };
