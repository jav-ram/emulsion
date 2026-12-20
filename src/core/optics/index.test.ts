import { describe, expect, test } from "vitest";
import { gaussianKernel } from "./index";

// gaussianKernel(sigma) returns the weights of a 1D blur.
// - length is 2 * radius + 1, with radius = Math.ceil(3 * sigma)
// - weight at offset x from the center is exp(-(x * x) / (2 * sigma * sigma))
// - then every weight is divided by the total, so they add up to 1
// - sigma <= 0 means "no blur": [1]
// Returning number[] or Float32Array are both fine.

const sum = (weights: ArrayLike<number>) => Array.from(weights).reduce((a, b) => a + b, 0);

describe("gaussianKernel", () => {
    test("length is 2 * ceil(3 * sigma) + 1", () => {
        expect(gaussianKernel(1)).toHaveLength(7);
        expect(gaussianKernel(2)).toHaveLength(13);
        expect(gaussianKernel(0.5)).toHaveLength(5);
        expect(gaussianKernel(1.1)).toHaveLength(9);
    });

    test("weights add up to 1", () => {
        for (const sigma of [0.3, 0.5, 1, 1.7, 2, 5, 12.5]) {
            expect(sum(gaussianKernel(sigma))).toBeCloseTo(1, 5);
        }
    });

    test("known values for sigma 1", () => {
        const expected = [0.004433, 0.054006, 0.242036, 0.39905, 0.242036, 0.054006, 0.004433];
        const kernel = Array.from(gaussianKernel(1));
        expected.forEach((value, i) => expect(kernel[i]).toBeCloseTo(value, 5));
    });

    test("is symmetric around the center", () => {
        const kernel = Array.from(gaussianKernel(2.5));
        expect(kernel).toEqual([...kernel].reverse());
    });

    test("center is the biggest and weights shrink outwards", () => {
        const kernel = Array.from(gaussianKernel(3));
        const center = (kernel.length - 1) / 2;
        for (let i = center; i < kernel.length - 1; i++) {
            expect(kernel[i]).toBeGreaterThan(kernel[i + 1]);
        }
    });

    test("bigger sigma spreads the weight: lower center", () => {
        const narrow = Array.from(gaussianKernel(1));
        const wide = Array.from(gaussianKernel(2));
        expect(wide[6]).toBeCloseTo(0.199676, 5);
        expect(wide[6]).toBeLessThan(narrow[3]);
    });

    test("reach sets the radius: ceil(reach * sigma)", () => {
        expect(gaussianKernel(1, 2)).toHaveLength(5);
        expect(gaussianKernel(2, 4)).toHaveLength(17);
        expect(gaussianKernel(1.5, 2)).toHaveLength(7);
    });

    test("reach still adds up to 1, and defaults to 3", () => {
        expect(sum(gaussianKernel(1, 2))).toBeCloseTo(1, 5);
        expect(sum(gaussianKernel(3, 5))).toBeCloseTo(1, 5);
        expect(Array.from(gaussianKernel(1.7))).toEqual(Array.from(gaussianKernel(1.7, 3)));
    });

    test("sigma 0 or less means no blur", () => {
        expect(Array.from(gaussianKernel(0))).toEqual([1]);
        expect(Array.from(gaussianKernel(-2))).toEqual([1]);
    });
});
