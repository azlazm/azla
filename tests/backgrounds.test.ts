import { describe, expect, it } from "vitest";
import { fitSize } from "../src/lib/backgrounds/types";

describe("background size", () => {
  it("shrinks large photos into 1280x720", () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 960, height: 720 });
    expect(fitSize(3840, 2160)).toEqual({ width: 1280, height: 720 });
  });
  it("does not enlarge small images", () => {
    expect(fitSize(640, 360)).toEqual({ width: 640, height: 360 });
  });
});
