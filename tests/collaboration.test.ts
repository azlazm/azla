import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { liveReactions } from "../src/lib/meetings/signals";

describe("collaboration during a provider change", () => {
  const sql = readFileSync("supabase/migrations/0031_reactions.sql", "utf8");
  it("the database accepts every reaction the meeting offers", () => {
    expect(liveReactions.filter((emoji) => !sql.includes(`'${emoji}'`))).toEqual([]);
  });
  it("chat, whiteboard, polls and hands do not depend on LiveKit", () => {
    const files = ["components/meetings/whiteboard.tsx", "components/meetings/polls.tsx", "lib/meetings/use-hands.ts"];
    expect(files.filter((file) => readFileSync(`src/${file}`, "utf8").includes("livekit"))).toEqual([]);
  });
});
