// Step 4. Grain models: statistical, physical, noise, auto.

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
