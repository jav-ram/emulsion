// Step 3. Light inside the film: scattering and halation.

import { createPlane, type Plane } from "../plane";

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

export const blurPlane = (plane: Plane, sigma: number, reach: number = 3): Plane => {
    const { width, height } = plane;
    const rowBlurPlane = createPlane(width, height);
    const columnBlurPlane = createPlane(width, height);

    const kernel = gaussianKernel(sigma, reach);
    const radius = (kernel.length - 1) / 2;

    // Blur the plane in the row direction
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let sum = 0;
            for (let i = -radius; i <= radius; i++) {
                // Clamp the index to the width of the plane
                const xx = Math.min(width - 1, Math.max(0, x + i));
                // Add the value to the sum
                sum += kernel[i + radius] * plane.data[y * width + xx];
            }
            // Set the value to the blurred pixel
            rowBlurPlane.data[y * width + x] = sum;
        }
    }

    // Blur the plane in the column direction
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let sum = 0;
            for (let i = -radius; i <= radius; i++) {
                // Clamp the index to the height of the plane
                const yy = Math.min(height - 1, Math.max(0, y + i));
                // Add the value to the sum using the row blurred plane
                sum += kernel[i + radius] * rowBlurPlane.data[yy * width + x];
            }
            // Set the value to the blurred pixel
            columnBlurPlane.data[y * width + x] = sum;
        }
    }

    return columnBlurPlane;
}

export const umToPixels = (
    um: number,
    width: number,
    height: number,
    frameMm: number = 36, // frame size in mm
): number => {
    const longSide = Math.max(width, height);
    const frameUm = frameMm * 1000;

    const umPerPixel = frameUm / longSide;
    return um / umPerPixel;
};

export const halation = (plane: Plane, sigma: number, strength: number, reach = 3): Plane => {
    const blurred = blurPlane(plane, sigma, reach).data;

    const halationData =
        plane.data.map((pixel, index) => pixel + strength * blurred[index]);

    return createPlane(plane.width, plane.height, halationData);
}
