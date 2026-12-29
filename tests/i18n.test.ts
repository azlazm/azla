import { describe, expect, it } from "vitest";
import { ar } from "../src/lib/i18n/ar";
import { de } from "../src/lib/i18n/de";
import { en } from "../src/lib/i18n/en";
import { es } from "../src/lib/i18n/es";
import { fr } from "../src/lib/i18n/fr";
import { id } from "../src/lib/i18n/id";
import { ja } from "../src/lib/i18n/ja";
import { direction, locales } from "../src/lib/i18n/locales";
import { pt } from "../src/lib/i18n/pt";
import { zh } from "../src/lib/i18n/zh";

const all = { en, id, es, ar, zh, pt, fr, de, ja };

describe("translations", () => {
  it("has a dictionary for every offered language", () => {
    expect(Object.keys(all).sort()).toEqual(locales.map((l) => l.code).sort());
  });
  it("has the same keys and no empty strings in every language", () => {
    for (const words of Object.values(all)) {
      expect(Object.keys(words).sort()).toEqual(Object.keys(en).sort());
      expect(Object.values(words).filter((v) => !v.trim())).toEqual([]);
    }
  });
  it("lays Arabic out right to left", () => {
    expect(direction("ar")).toBe("rtl");
    expect(direction("es")).toBe("ltr");
  });
});
