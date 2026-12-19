import { describe, expect, test } from "vitest";
import { createPlane, planesToRgba, rgbaToPlanes } from "./index";

describe("createPlane", () => {
  test("has the given size and one zero per pixel", () => {
    const plane = createPlane(3, 2);
    expect(plane.width).toBe(3);
    expect(plane.height).toBe(2);
    expect(plane.data).toBeInstanceOf(Float32Array);
    expect(Array.from(plane.data)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe("rgbaToPlanes", () => {
  // A 2x1 image. Each pixel is 4 bytes: red, green, blue, alpha.
  const twoPixels = new Uint8ClampedArray([
    255, 0, 128, 255, // pixel 0
    0, 128, 255, 255, // pixel 1
  ]);

  test("makes three planes of the image size", () => {
    const { r, g, b } = rgbaToPlanes(twoPixels, 2, 1);
    for (const plane of [r, g, b]) {
      expect(plane.width).toBe(2);
      expect(plane.height).toBe(1);
      expect(plane.data.length).toBe(2);
    }
  });

  test("splits the channels and converts them to linear", () => {
    const { r, g, b } = rgbaToPlanes(twoPixels, 2, 1);
    const half = 0.215861; // sRGB 128/255 in linear light

    expect(r.data[0]).toBeCloseTo(1, 5);
    expect(r.data[1]).toBeCloseTo(0, 5);

    expect(g.data[0]).toBeCloseTo(0, 5);
    expect(g.data[1]).toBeCloseTo(half, 5);

    expect(b.data[0]).toBeCloseTo(half, 5);
    expect(b.data[1]).toBeCloseTo(1, 5);
  });

  test("throws when the byte count does not match the size", () => {
    expect(rgbaToPlanes).toBeTypeOf("function");
    expect(() => rgbaToPlanes(twoPixels, 3, 1)).toThrow();
  });
});

describe("planesToRgba", () => {
  test("clamps values outside 0..1", () => {
    const r = createPlane(1, 1);
    const g = createPlane(1, 1);
    const b = createPlane(1, 1);
    r.data[0] = 1.5;
    g.data[0] = -0.2;
    b.data[0] = 1;
    expect(Array.from(planesToRgba({ r, g, b }))).toEqual([255, 0, 255, 255]);
  });
});

describe("round trip", () => {
  test("bytes to planes and back gives the same image", () => {
    // 16x16 = 256 pixels, so every byte value shows up in every channel.
    const width = 16;
    const height = 16;
    const image = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      image[i * 4] = i;
      image[i * 4 + 1] = 255 - i;
      image[i * 4 + 2] = (i + 100) % 256;
      image[i * 4 + 3] = 255;
    }

    const back = planesToRgba(rgbaToPlanes(image, width, height));
    expect(Array.from(back)).toEqual(Array.from(image));
  });
});
