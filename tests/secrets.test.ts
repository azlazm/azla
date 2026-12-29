import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

describe("server secrets", () => {
  const source = files("src").map((path) => ({ path, text: readFileSync(path, "utf8") }));
  it("are never public variables", () => {
    for (const { text } of source) expect(text).not.toMatch(/NEXT_PUBLIC_\w*(SECRET|SERVICE_ROLE)/);
  });
  it("are not imported by browser code", () => {
    for (const { text } of source.filter((f) => f.text.startsWith('"use client"')))
      expect(text).not.toMatch(/supabase\/admin|lib\/livekit"|SERVICE_ROLE|API_SECRET/);
  });
});
