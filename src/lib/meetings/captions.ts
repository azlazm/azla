import type { Locale } from "@/lib/i18n/locales";

/** Speech recognition language for each language of the app. */
export const speechLanguages: Record<Locale, string> = {
  en: "en-US", id: "id-ID", es: "es-ES", ar: "ar-SA", zh: "zh-CN", pt: "pt-BR", fr: "fr-FR", de: "de-DE", ja: "ja-JP",
};
export const captionSizes = ["text-sm", "text-base", "text-xl", "text-3xl"] as const;
export const maxCaption = 240;

export type Line = { key: string; user: string; text: string; final: boolean; at: number };

/** Long sentences keep their newest part, which is what the speaker is saying now. */
export const trimCaption = (text: string) => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > maxCaption ? `…${clean.slice(-(maxCaption - 1))}` : clean;
};

/** A speaker's unfinished line is replaced; finished lines stay until newer ones push them out. */
export function addLine(lines: Line[], line: Line, keep = 4): Line[] {
  const open = lines.findIndex((l) => l.user === line.user && !l.final);
  const next = open < 0 ? [...lines, line] : lines.map((l, i) => (i === open ? { ...line, key: l.key } : l));
  return next.slice(-keep);
}
