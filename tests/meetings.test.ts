import { describe, expect, it } from "vitest";
import { createSchema, parseCode } from "../src/lib/meetings/schemas";

describe("meeting input", () => {
  it("reads codes and invitation links", () => {
    expect(parseCode("ABC-defg-hjk")).toBe("abc-defg-hjk");
    expect(parseCode("https://azla.vercel.app/m/abc-defg-hjk?x=1")).toBe("abc-defg-hjk");
    expect(parseCode("1234567890")).toBe("1234567890");
    expect(parseCode("../app")).toBeNull();
  });
  it("validates new meetings", () => {
    expect(createSchema.parse({ title: "A", waitingRoom: "on" }).waitingRoom).toBe(true);
    expect(createSchema.parse({ title: "A" }).waitingRoom).toBe(false);
    expect(createSchema.safeParse({ title: " ", waitingRoom: "on" }).success).toBe(false);
    expect(createSchema.safeParse({ title: "A", password: "12" }).success).toBe(false);
  });
});
