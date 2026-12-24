import { describe, expect, it } from "vitest";
import { registerSchema, safeNext } from "../src/lib/auth/schemas";

describe("auth input", () => {
  it("rejects weak passwords and bad emails", () => {
    const base = { email: "a@b.co", password: "abcdefg1", displayName: "A" };
    expect(registerSchema.safeParse(base).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, password: "abcdefgh" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, email: "nope" }).success).toBe(false);
  });
  it("only allows same-site redirects", () => {
    expect(safeNext("/reset-password")).toBe("/reset-password");
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", null]) expect(safeNext(bad)).toBe("/app");
  });
});
