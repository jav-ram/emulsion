import { describe, expect, test } from "vitest";
import {
    SPEED_POINT_EXPOSURE,
    developProbability,
    findPhotonsForDensity,
    grainArea,
    photonsPerExposure,
    silverDensity,
} from "./index";
import type { Grain } from "../stock";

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

// grainArea(radiusUm): the area a grain covers, seen from above (a disk), in um^2.
describe("grainArea", () => {
    test("is pi times radius squared", () => {
        expect(grainArea(1)).toBeCloseTo(Math.PI, 6);
        expect(grainArea(0.4)).toBeCloseTo(0.502655, 5);
        expect(grainArea(0)).toBe(0);
    });

    test("twice the radius covers four times the area", () => {
        expect(grainArea(0.8)).toBeCloseTo(4 * grainArea(0.4), 6);
    });
});

// silverDensity(photonsPerUm2, grains): how dark the film gets at one spot.
// For each group of grains:
//   meanPhotons = photonsPerUm2 * grainArea(radiusUm)       photons one grain catches
//   developed   = perUm2 * developProbability(meanPhotons, threshold)   grains per um^2
//   covered     = developed * grainArea(radiusUm)            silver area per um^2
// density = (sum of covered over all groups) / Math.LN10
// For now every grain in a group has radius radiusUm (radiusSpread is not used yet).
const simpleBwGrain: Grain = { radiusUm: 0.4, radiusSpread: 0.3, perUm2: 8, threshold: 4 };
const small: Grain = { radiusUm: 0.4, radiusSpread: 0, perUm2: 8, threshold: 4 };
const big: Grain = { radiusUm: 0.8, radiusSpread: 0, perUm2: 1, threshold: 4 };

describe("silverDensity", () => {
    test("no light: no density", () => {
        expect(silverDensity(0, [simpleBwGrain])).toBe(0);
    });

    test("known values for the simple B&W grain", () => {
        expect(silverDensity(1, [simpleBwGrain])).toBeCloseTo(0.003118, 5);
        expect(silverDensity(2, [simpleBwGrain])).toBeCloseTo(0.033733, 5);
        // 7.957747 photons/um^2 is 4 photons per grain, the threshold
        expect(silverDensity(7.957747, [simpleBwGrain])).toBeCloseTo(0.989389, 5);
        expect(silverDensity(20, [simpleBwGrain])).toBeCloseTo(1.72904, 5);
    });

    test("a lot of light develops every grain: the film's maximum density", () => {
        // 8 grains/um^2 * 0.502655 um^2 / ln 10
        expect(silverDensity(1e6, [simpleBwGrain])).toBeCloseTo(1.746402, 5);
    });

    test("more light is never lighter: an S-shaped curve", () => {
        let previous = 0;
        for (const photons of [0.5, 1, 2, 4, 8, 16, 32, 64]) {
            const density = silverDensity(photons, [simpleBwGrain]);
            expect(density).toBeGreaterThan(previous);
            previous = density;
        }
    });

    test("groups of grains add up", () => {
        expect(silverDensity(3, [small])).toBeCloseTo(0.116391, 5);
        expect(silverDensity(3, [big])).toBeCloseTo(0.743632, 5);
        expect(silverDensity(3, [small, big])).toBeCloseTo(0.860023, 5);
        expect(silverDensity(1e6, [small, big])).toBeCloseTo(2.619603, 5);
    });

    test("bigger grains need less light: they catch more photons", () => {
        const fractionDeveloped = (grain: Grain, photons: number) =>
            silverDensity(photons, [grain]) / silverDensity(1e6, [grain]);
        expect(fractionDeveloped(big, 3)).toBeGreaterThan(0.8);
        expect(fractionDeveloped(small, 3)).toBeLessThan(0.1);
    });

    test("no grains: no density", () => {
        expect(silverDensity(10, [])).toBe(0);
    });
});

// findPhotonsForDensity(targetDensity, grains): the light (photons/um^2) that
// makes the film reach targetDensity. silverDensity only goes up with more
// light, so search for it by halving (bisection):
//   1. find a high value whose density is >= target (start at 1, keep doubling)
//   2. low = 0. Repeat many times: mid = (low + high) / 2;
//      density(mid) < target ? low = mid : high = mid
// If the film can never get that dark, throw an error that mentions "density".
const fastGrain: Grain = { radiusUm: 0.8, radiusSpread: 0, perUm2: 2, threshold: 4 };

describe("findPhotonsForDensity", () => {
    test("the light it finds gives the density asked for", () => {
        for (const target of [0.1, 0.5, 1, 1.5]) {
            const photons = findPhotonsForDensity(target, [simpleBwGrain]);
            expect(silverDensity(photons, [simpleBwGrain])).toBeCloseTo(target, 6);
        }
    });

    test("known values for the simple B&W grain", () => {
        expect(findPhotonsForDensity(0.1, [simpleBwGrain])).toBeCloseTo(2.8465, 4);
        expect(findPhotonsForDensity(1, [simpleBwGrain])).toBeCloseTo(8.019864, 4);
    });

    test("works with several groups of grains", () => {
        expect(findPhotonsForDensity(0.1, [small, big])).toBeCloseTo(0.905458, 4);
    });

    test("bigger grains need less light", () => {
        expect(findPhotonsForDensity(0.1, [fastGrain])).toBeCloseTo(0.711625, 4);
        expect(findPhotonsForDensity(0.1, [fastGrain])).toBeLessThan(findPhotonsForDensity(0.1, [simpleBwGrain]));
    });

    test("a very slow film with tiny grains needs a lot of light", () => {
        const tiny: Grain = { radiusUm: 0.05, radiusSpread: 0, perUm2: 300, threshold: 6 };
        const photons = findPhotonsForDensity(0.1, [tiny]);
        expect(photons).toBeGreaterThan(100);
        expect(silverDensity(photons, [tiny])).toBeCloseTo(0.1, 6);
    });

    test("density 0 needs no light", () => {
        expect(findPhotonsForDensity(0, [simpleBwGrain])).toBeCloseTo(0, 6);
    });

    test("a density darker than the film can get is an error", () => {
        // the simple B&W grain tops out at 1.746
        expect(() => findPhotonsForDensity(2, [simpleBwGrain])).toThrow(/density/);
        expect(() => findPhotonsForDensity(0.1, [])).toThrow(/density/);
    });
});

// ISO speed: a film's speed point is the exposure where it reaches density 0.1.
// A light meter puts middle gray (0.18) about 10 times above that, so the
// speed point is at exposure SPEED_POINT_EXPOSURE = 0.018.
// photonsPerExposure(grains) is the number that turns an exposure into
// photons/um^2 so that this film hits density 0.1 exactly at 0.018:
//   photonsPerExposure = findPhotonsForDensity(0.1, grains) / SPEED_POINT_EXPOSURE
describe("photonsPerExposure", () => {
    test("the speed point is a tenth of middle gray", () => {
        expect(SPEED_POINT_EXPOSURE).toBeCloseTo(0.018, 6);
    });

    test("known value for the simple B&W grain", () => {
        expect(photonsPerExposure([simpleBwGrain])).toBeCloseTo(158.1389, 3);
    });

    test("at the speed point exposure the film reaches density 0.1", () => {
        for (const grains of [[simpleBwGrain], [fastGrain], [small, big]]) {
            const photons = SPEED_POINT_EXPOSURE * photonsPerExposure(grains);
            expect(silverDensity(photons, grains)).toBeCloseTo(0.1, 6);
        }
    });

    test("a faster film needs fewer photons for the same exposure", () => {
        expect(photonsPerExposure([fastGrain])).toBeCloseTo(39.5347, 3);
        expect(photonsPerExposure([fastGrain])).toBeLessThan(photonsPerExposure([simpleBwGrain]));
    });
});
