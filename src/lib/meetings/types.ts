export type Lobby = {
  id: string; code: string; title: string; status: "scheduled" | "live" | "ended" | "cancelled";
  locked: boolean; invite_only: boolean; host: string; has_password: boolean; mine: "waiting" | "admitted" | "rejected" | "removed" | null;
};
export type Person = {
  user_id: string; display_name: string; avatar_url: string | null;
  role: "host" | "cohost" | "participant"; status: "waiting" | "admitted";
};
export type RoomSettings = {
  locked: boolean; waiting_room: boolean; allow_screen_share: boolean;
  allow_chat: boolean; allow_private_chat: boolean; allow_unmute: boolean; allow_whiteboard: boolean; webinar: boolean;
};
export type MeetingRow = { id: string; code: string; title: string; status: Lobby["status"]; created_at: string; starts_at: string | null; ended_at: string | null; mine: boolean };
