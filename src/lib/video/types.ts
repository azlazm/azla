export type Provider = "livekit" | "hms";
export type HmsJoin = { provider: "hms"; token: string };
export const videoModes = ["auto", "livekit", "hms"] as const;
export type VideoSettings = {
  enabled: boolean; mode: (typeof videoModes)[number]; threshold: number;
  livekitLimit: number; livekitUsed: number; hmsLimit: number; hmsUsed: number; unavailable: boolean;
  active: { livekit: number; hms: number }; events: { at: string; kind: string; title: string | null }[];
};
