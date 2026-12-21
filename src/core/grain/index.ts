// Step 4. Grain models: statistical, physical, noise, auto.

import type { Grain } from "../stock";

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
