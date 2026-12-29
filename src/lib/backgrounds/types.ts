export type Background = { id: string; owner_id: string | null; name: string; category: string; path: string; published: boolean; url: string };
export const imageTypes = ["image/jpeg", "image/png", "image/webp"];

/** Fits inside 1280x720 without enlarging, so large photos do not slow the video down. */
export function fitSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, 1280 / width, 720 / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
