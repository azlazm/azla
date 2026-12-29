import { describe, expect, it } from "vitest";
import { paymentSchema, proofMaxBytes, validImage } from "../src/lib/premium/schema";

const good = {
  plan: "monthly", amount: 25000, note: "Budi, 10:00",
  proof: "00000000-0000-0000-0000-00000000000b/00000000-0000-0000-0000-000000000001.jpg",
};

describe("QRIS payment submission", () => {
  it("needs both a proof and a note", () => {
    expect(paymentSchema.safeParse(good).success).toBe(true);
    for (const bad of [{ ...good, note: "   " }, { ...good, note: undefined }, { ...good, proof: "" }, { ...good, proof: undefined }])
      expect(paymentSchema.safeParse(bad).success).toBe(false);
  });
  it("accepts only small jpg, png or webp images", () => {
    expect(validImage({ type: "image/webp", size: 1000 })).toBe(true);
    expect(validImage({ type: "application/pdf", size: 1000 })).toBe(false);
    expect(validImage({ type: "image/png", size: proofMaxBytes + 1 })).toBe(false);
    expect(validImage({ type: "image/png", size: 0 })).toBe(false);
  });
});
