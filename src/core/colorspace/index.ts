// Step 0. Encoded sRGB <-> scene-linear RGB. Used again for the final output.

const LINEAR_SLOPE = 12.92;


export const srgbToLinear = (color: number) => {
    if (color <= 0.04045) {
        return color / LINEAR_SLOPE;
    }
    return ((color + 0.055) / 1.055) ** 2.4;
};

export const linearToSrgb = (color: number) => {
    if (color <= 0.0031308) {
        return color * LINEAR_SLOPE;
    }
    return 1.055 * color ** (1 / 2.4) - 0.055;
};

