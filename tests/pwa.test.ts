import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nextIndex } from "../src/lib/carousel";
import { dayKey, monthCells } from "../src/lib/calendar";
import { assetLinks } from "../src/lib/pwa/assetlinks";
import { installGuide, offerAllowed } from "../src/lib/pwa/logic";
import { isNewer } from "../src/lib/pwa/update";

const size = (path: string) => { const b = readFileSync(path); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

describe("installable app", () => {
  it("has icons of the declared sizes", () => {
    for (const s of [192, 512]) for (const kind of ["icon", "maskable"]) expect(size(`public/icons/${kind}-${s}.png`)).toEqual([s, s]);
    expect(size("src/app/apple-icon.png")).toEqual([180, 180]);
  });
  it("never caches pages or other origins", () => {
    const sw = readFileSync("public/sw.js", "utf8");
    expect(sw).toContain("url.origin !== self.location.origin");
    expect(sw).toContain('respondWith(fetch(request).catch(() => caches.match("/offline.html")))');
  });
  it("reports a new version only when both builds are known and differ", () => {
    expect([isNewer("2", "1"), isNewer("1", "1"), isNewer("", "1"), isNewer("2", ""), isNewer(undefined, "1")]).toEqual([true, false, false, false, false]);
  });
  it("keeps the meeting screen free of page refreshes, which would reload after a deployment", () => {
    for (const file of ["room", "meeting-room", "time-left"]) expect(readFileSync(`src/components/meetings/${file}.tsx`, "utf8")).not.toContain("router.refresh");
  });
  it("does not offer again for 30 days after dismissal", () => {
    const day = 86_400_000;
    expect(offerAllowed(null, 0)).toBe(true);
    expect(offerAllowed("0", 29 * day)).toBe(false);
    expect(offerAllowed("0", 30 * day)).toBe(true);
  });
  it("picks install steps by device", () => {
    expect(installGuide("Mozilla/5.0 (iPhone)")).toBe("ios");
    expect(installGuide("Mozilla/5.0 (Macintosh) Safari", 5)).toBe("ios");
    expect(installGuide("Mozilla/5.0 (Linux; Android 15) Chrome/140")).toBe("android");
    expect(installGuide("Mozilla/5.0 (Windows NT 10.0) Chrome/140")).toBe("desktop");
    expect(installGuide("Mozilla/5.0 (X11; Linux) Firefox/140")).toBe("other");
    expect(installGuide("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15")).toBe("mac");
    expect(installGuide("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140 Safari/537.36")).toBe("desktop");
    expect(installGuide("Mozilla/5.0 (Macintosh; rv:140.0) Gecko/20100101 Firefox/140.0")).toBe("other");
  });
  it("publishes asset links only for a complete, valid configuration", () => {
    const print = Array(32).fill("ab").join(":");
    expect(assetLinks(undefined, print)).toEqual([]);
    expect(assetLinks("app.vercel.azla.twa", "nonsense")).toEqual([]);
    expect(assetLinks("app.vercel.azla.twa", print)[0].target.sha256_cert_fingerprints).toEqual([print.toUpperCase()]);
  });
});

describe("colour contrast", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const tokens = (selector: string) => Object.fromEntries([...css.split(`\n${selector} {`)[1].split("}")[0].matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
  const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  it("keeps text at 4.5:1 or better in both themes", () => {
    for (const theme of [":root", ".dark"]) {
      const t = tokens(theme);
      const weak: string[] = [];
      for (const fg of ["foreground", "muted-foreground", "primary", "teal", "violet", "success", "warning", "danger"]) {
        for (const bg of ["background", "surface"]) if (ratio(t[fg], t[bg]) < 4.5) weak.push(`${theme} ${fg} on ${bg}`);
      }
      for (const bg of ["primary", "primary-2"]) if (ratio(t["on-primary"], t[bg]) < 4.5) weak.push(`${theme} on-primary on ${bg}`);
      if (ratio(t.primary, t["primary-soft"]) < 4.5) weak.push(`${theme} primary on primary-soft`);
      expect(weak).toEqual([]);
    }
  });
});

describe("carousel and calendar", () => {
  it("wraps at both ends", () => {
    expect([nextIndex(0, -1, 15), nextIndex(14, 1, 15), nextIndex(3, 1, 15), nextIndex(0, 1, 0)]).toEqual([14, 0, 4, 0]);
  });
  it("builds a Monday-first month and keys days in the given zone", () => {
    expect(monthCells(2026, 11).slice(0, 2)).toEqual([null, "2026-12-01"]);
    expect(monthCells(2024, 1).filter(Boolean).length).toBe(29);
    expect(dayKey("2026-12-31T16:30:00Z", "Asia/Makassar")).toBe("2027-01-01");
  });
});
