// Step 4. Grain models: statistical, physical, noise, auto.

import type { Grain } from "../stock";

// how many photons make this film reach density 0.1,
// and make exposure 0.018 mean that many photons.
export const SPEED_POINT_EXPOSURE = 0.018;

export const developProbability = (meanPhotons: number, threshold: number): number => {
    // on P(0)
    let term = Math.exp(-meanPhotons);

    let sum = 0;
    for (let n = 0; n < threshold; n++) {
        sum += term;
        term = term * meanPhotons / (n + 1);
    }

    return Math.max(0, 1 - sum);
}

export const grainArea = (radiusUm: number): number => {
    return Math.PI * radiusUm * radiusUm;
}

export const silverDensity = (photonsPerUm2: number, grains: Grain[]): number => {
    let totalCoveredArea = 0;
    for (const grain of grains) {
        const area = grainArea(grain.radiusUm);
        const meanPhotons = photonsPerUm2 * area;
        const developedGrains = grain.perUm2 * developProbability(meanPhotons, grain.threshold);
        const coveredArea = developedGrains * area;

        totalCoveredArea += coveredArea;
    }
    return totalCoveredArea / Math.LN10;
}

export const findPhotonsForDensity = (targetDensity: number, grains: Grain[]): number => {
    let high = 1;
    let low = 0;
    let density = 0;

    while (silverDensity(high, grains) < targetDensity) {
        high = high * 2;
        if (high > Number.MAX_SAFE_INTEGER) {
            throw new Error(`film can never reach density ${targetDensity}`);
        }
    }


    for (let i = 0; i < 60; i++) {
        const mid = (high + low) / 2;
        density = silverDensity(mid, grains);
        if (density < targetDensity) {
            low = mid;
        } else {
            high = mid;
        }
    }

    // mid is the exposure that makes the film reach the target density
    return (high + low) / 2;
}

export const photonsPerExposure = (grains: Grain[]): number => {
    return findPhotonsForDensity(0.1, grains) / SPEED_POINT_EXPOSURE;
};
