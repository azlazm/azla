import type { Locale } from "@/lib/i18n/locales";

/*
 * Small drawn flags: Windows shows no flag emoji. Simplified for this size.
 * A flag stands for the language's usual region and is never the only label.
 */
const star = (cx: number, cy: number, r: number, fill: string) => (
  <polygon fill={fill} points={Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const d = i % 2 ? r * 0.4 : r;
    return `${(cx + d * Math.cos(a)).toFixed(2)},${(cy + d * Math.sin(a)).toFixed(2)}`;
  }).join(" ")} />
);
const rect = (x: number, y: number, w: number, h: number, fill: string) => <rect x={x} y={y} width={w} height={h} fill={fill} />;

const flags: Record<Locale, React.ReactNode> = {
  en: <>{rect(0, 0, 24, 16, "#012169")}<path d="M0 0L24 16M24 0L0 16" stroke="#fff" strokeWidth="3.2" /><path d="M0 0L24 16M24 0L0 16" stroke="#c8102e" strokeWidth="1.4" />
    <path d="M12 0V16M0 8H24" stroke="#fff" strokeWidth="5.4" /><path d="M12 0V16M0 8H24" stroke="#c8102e" strokeWidth="3.2" /></>,
  id: <>{rect(0, 0, 24, 8, "#e70011")}{rect(0, 8, 24, 8, "#fff")}</>,
  es: <>{rect(0, 0, 24, 16, "#aa151b")}{rect(0, 4, 24, 8, "#f1bf00")}</>,
  ar: <>{rect(0, 0, 24, 16, "#006c35")}{rect(5, 5, 14, 2.5, "#fff")}{rect(6, 11, 12, 1, "#fff")}{rect(16.5, 10.2, 1, 2.6, "#fff")}</>,
  zh: <>{rect(0, 0, 24, 16, "#ee1c25")}{star(5, 5, 3.2, "#ff0")}{star(10, 2, 1, "#ff0")}{star(12, 4.2, 1, "#ff0")}{star(12, 7, 1, "#ff0")}{star(10, 9, 1, "#ff0")}</>,
  pt: <>{rect(0, 0, 24, 16, "#da291c")}{rect(0, 0, 9.6, 16, "#046a38")}<circle cx="9.6" cy="8" r="3.2" fill="#ffe900" />{rect(8.2, 6.4, 2.8, 3.4, "#da291c")}</>,
  fr: <>{rect(0, 0, 8, 16, "#002654")}{rect(8, 0, 8, 16, "#fff")}{rect(16, 0, 8, 16, "#ce1126")}</>,
  de: <>{rect(0, 0, 24, 5.34, "#000")}{rect(0, 5.33, 24, 5.34, "#d00")}{rect(0, 10.66, 24, 5.34, "#ffce00")}</>,
  ja: <>{rect(0, 0, 24, 16, "#fff")}<circle cx="12" cy="8" r="4.8" fill="#bc002d" /></>,
};

export function Flag({ code }: { code: Locale }) {
  return <svg viewBox="0 0 24 16" aria-hidden focusable="false" className="h-4 w-6 shrink-0 rounded-sm ring-1 ring-border">{flags[code]}</svg>;
}
