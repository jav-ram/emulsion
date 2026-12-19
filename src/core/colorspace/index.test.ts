import { describe, expect, test } from "vitest";
import { linearToSrgb, srgbToLinear } from "./index";

// Pairs of the same brightness: [sRGB, linear].
const KNOWN_VALUES = [
  [0, 0],
  [0.02, 0.001548], // dark: straight line part
  [0.04045, 0.0031308], // where the line meets the curve
  [0.5, 0.214041],
  [0.735357, 0.5],
  [1, 1],
] as const;

describe("srgbToLinear", () => {
  test.each(KNOWN_VALUES)("sRGB %f becomes linear %f", (srgb, linear) => {
    expect(srgbToLinear(srgb)).toBeCloseTo(linear, 5);
  });
});

describe("linearToSrgb", () => {
  test.each(KNOWN_VALUES)("sRGB %f comes from linear %f", (srgb, linear) => {
    expect(linearToSrgb(linear)).toBeCloseTo(srgb, 5);
  });
});

describe("both directions", () => {
  test("every 8-bit value survives the round trip exactly", () => {
    for (let i = 0; i <= 255; i++) {
      const back = linearToSrgb(srgbToLinear(i / 255));
      expect(Math.round(back * 255)).toBe(i);
    }
  });

  test("brighter input always gives brighter output", () => {
    for (let i = 1; i <= 1000; i++) {
      const darker = (i - 1) / 1000;
      const brighter = i / 1000;
      expect(srgbToLinear(brighter)).toBeGreaterThan(srgbToLinear(darker));
      expect(linearToSrgb(brighter)).toBeGreaterThan(linearToSrgb(darker));
    }
  });
});
