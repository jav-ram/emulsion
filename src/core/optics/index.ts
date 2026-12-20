// Step 3. Light inside the film: scattering and halation.

export const gaussianKernel = (
    sigma: number,
    reach: number = 3,
): Float32Array => {
    if (sigma <= 0) {
        return Float32Array.of(1);
    }

    const radius = Math.ceil(sigma * reach);
    const kernel = new Float32Array(2 * radius + 1);

    // Calculate the Gaussian kernel
    for (let i = -radius; i <= radius; i++) {
        kernel[i + radius] = Math.exp(-i * i / (2 * sigma * sigma));
    }

    // Normalize the kernel
    const sum = kernel.reduce((a, b) => a + b, 0);
    return kernel.map(x => x / sum);
}
