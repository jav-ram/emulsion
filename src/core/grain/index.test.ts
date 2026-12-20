import { describe, expect, test } from "vitest";
import { developProbability } from "./index";

// developProbability(meanPhotons, threshold): the chance that a grain catches
// at least `threshold` photons, when on average it catches `meanPhotons`.
// Photon hits follow a Poisson distribution, so:
//   P(exactly j) = e^(-mean) * mean^j / j!
//   P(at least k) = 1 - (P(0) + P(1) + ... + P(k - 1))
describe("developProbability", () => {
    test("threshold 1: any photon develops the grain", () => {
        // 1 - P(0) = 1 - e^(-mean)
        expect(developProbability(1, 1)).toBeCloseTo(0.632121, 5);
        expect(developProbability(2, 1)).toBeCloseTo(0.864665, 5);
    });

    test("known values for higher thresholds", () => {
        expect(developProbability(0.5, 2)).toBeCloseTo(0.090204, 5);
        expect(developProbability(1, 4)).toBeCloseTo(0.018988, 5);
        expect(developProbability(4, 4)).toBeCloseTo(0.56653, 5);
        expect(developProbability(10, 4)).toBeCloseTo(0.989664, 5);
    });

    test("no light: the grain never develops", () => {
        expect(developProbability(0, 1)).toBe(0);
        expect(developProbability(0, 4)).toBe(0);
    });

    test("threshold 0 or less: the grain always develops", () => {
        expect(developProbability(0, 0)).toBe(1);
        expect(developProbability(3, 0)).toBe(1);
        expect(developProbability(3, -1)).toBe(1);
    });

    test("more light makes a grain more likely to develop", () => {
        let previous = 0;
        for (const mean of [0.5, 1, 2, 4, 8, 16]) {
            const p = developProbability(mean, 4);
            expect(p).toBeGreaterThan(previous);
            previous = p;
        }
    });

    test("a higher threshold makes a grain less likely to develop", () => {
        let previous = 1;
        for (const threshold of [1, 2, 3, 4, 5, 6]) {
            const p = developProbability(3, threshold);
            expect(p).toBeLessThan(previous);
            previous = p;
        }
    });

    test("always between 0 and 1, even for a lot of light or a big threshold", () => {
        expect(developProbability(200, 4)).toBeCloseTo(1, 6);
        expect(developProbability(50, 50)).toBeCloseTo(0.518808, 5);
        for (const [mean, threshold] of [[200, 4], [50, 50], [0.01, 6], [30, 100]]) {
            const p = developProbability(mean, threshold);
            expect(p).toBeGreaterThanOrEqual(0);
            expect(p).toBeLessThanOrEqual(1);
        }
    });
});
