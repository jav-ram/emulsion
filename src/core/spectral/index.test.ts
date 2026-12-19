import { describe, expect, test } from "vitest";
import { exposeLayer, layerResponse, sampleCurve } from "./index";
import { createPlane } from "../plane";
import { parseStock } from "../stock";
import simpleBw from "../../../stocks/simple-bw.yaml?raw";

// Visible light, 380 to 729 nm, split into three bands, one per channel:
//   blue  380..489  (110 nm)
//   green 490..579  ( 90 nm)
//   red   580..729  (150 nm)
// 350 wavelengths in total, one every nanometer.

describe("sampleCurve", () => {
  const ramp: [number, number][] = [
    [400, 0],
    [500, 1],
    [600, 1],
  ];

  test("returns the value at a point", () => {
    expect(sampleCurve(ramp, 400)).toBe(0);
    expect(sampleCurve(ramp, 500)).toBe(1);
    expect(sampleCurve(ramp, 600)).toBe(1);
  });

  test("draws a straight line between points", () => {
    expect(sampleCurve(ramp, 450)).toBeCloseTo(0.5);
    expect(sampleCurve(ramp, 425)).toBeCloseTo(0.25);
    expect(sampleCurve(ramp, 550)).toBeCloseTo(1);
  });

  test("is zero outside the curve", () => {
    expect(sampleCurve(ramp, 399)).toBe(0);
    expect(sampleCurve(ramp, 601)).toBe(0);
  });
});

describe("layerResponse", () => {
  test("a layer that sees every color equally", () => {
    const response = layerResponse([
      [380, 1],
      [730, 1],
    ]);
    expect(response.b).toBeCloseTo(110 / 350);
    expect(response.g).toBeCloseTo(90 / 350);
    expect(response.r).toBeCloseTo(150 / 350);
    // White light (1, 1, 1) on this layer gives exposure 1.
    expect(response.r + response.g + response.b).toBeCloseTo(1);
  });

  test("a layer that only sees blue", () => {
    const response = layerResponse([
      [380, 1],
      [489, 1],
      [490, 0],
      [730, 0],
    ]);
    expect(response.b).toBeCloseTo(110 / 350);
    expect(response.g).toBe(0);
    expect(response.r).toBe(0);
  });

  test("a layer that only sees red", () => {
    const response = layerResponse([
      [380, 0],
      [579, 0],
      [580, 1],
      [730, 1],
    ]);
    expect(response.b).toBe(0);
    expect(response.g).toBe(0);
    expect(response.r).toBeCloseTo(150 / 350);
  });

  test("the example film sees red less than blue", () => {
    const { sensitivity } = parseStock(simpleBw).layers[0];
    const response = layerResponse(sensitivity);
    expect(response.b).toBeCloseTo(0.2337, 3);
    expect(response.g).toBeCloseTo(0.2194, 3);
    expect(response.r).toBeCloseTo(0.1481, 3);
    expect(response.r).toBeLessThan(response.b);
  });
});

describe("exposeLayer", () => {
  // A 2x1 image: one pure red pixel, one gray pixel.
  const makePlanes = () => {
    const r = createPlane(2, 1);
    const g = createPlane(2, 1);
    const b = createPlane(2, 1);
    r.data.set([1, 0.5]);
    g.data.set([0, 0.5]);
    b.data.set([0, 0.5]);
    return { r, g, b };
  };

  test("adds up the channels, each times its weight", () => {
    const exposure = exposeLayer(makePlanes(), { r: 0.5, g: 0.25, b: 0.125 });
    expect(exposure.width).toBe(2);
    expect(exposure.height).toBe(1);
    expect(exposure.data[0]).toBeCloseTo(0.5); // 1*0.5
    expect(exposure.data[1]).toBeCloseTo(0.4375); // 0.5*0.5 + 0.5*0.25 + 0.5*0.125
  });

  test("does not change the image it reads", () => {
    const planes = makePlanes();
    exposeLayer(planes, { r: 0.5, g: 0.25, b: 0.125 });
    expect(Array.from(planes.r.data)).toEqual([1, 0.5]);
  });
});
