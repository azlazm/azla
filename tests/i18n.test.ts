import { describe, expect, it } from "vitest";
import { en } from "../src/lib/i18n/en";
import { id } from "../src/lib/i18n/id";

describe("translations", () => {
  it("has the same keys in every language", () => {
    expect(Object.keys(id).sort()).toEqual(Object.keys(en).sort());
  });
  it("has no empty strings", () => {
    expect([...Object.values(en), ...Object.values(id)].every((v) => v.trim())).toBe(true);
  });
});
