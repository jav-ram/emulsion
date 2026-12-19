// Step 0. Image data passed between stages: one Float32Array per plane, one
// value per pixel (the red channel, or the exposure of one emulsion layer).

import { linearToSrgb, srgbToLinear } from "../colorspace";


export interface Plane {
    width: number;
    height: number;
    data: Float32Array;
}

export interface RGBAPlanes {
    r: Plane;
    g: Plane;
    b: Plane;
}

export const createPlane = (width: number, height: number): Plane => {
    const plane: Plane = {
        width,
        height,
        data: new Float32Array(width * height),
    };
    return plane;
};

export const rgbaToPlanes = (
    rgba: Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
): RGBAPlanes => {
    if (rgba.length !== width * height * 4) {
        throw new Error("Invalid rgba length");
    }

    const red = createPlane(width, height);
    const green = createPlane(width, height);
    const blue = createPlane(width, height);
    for (let i = 0; i < width * height; i++) {
        const index = i * 4;
        red.data[i] = srgbToLinear(rgba[index] / 255);
        green.data[i] = srgbToLinear(rgba[index + 1] / 255);
        blue.data[i] = srgbToLinear(rgba[index + 2] / 255);
    }
    return { r: red, g: green, b: blue };
};

export const planesToRgba = (planes: RGBAPlanes): Uint8ClampedArray => {
    const rgb = new Uint8ClampedArray(planes.r.width * planes.r.height * 4);
    for (let i = 0; i < planes.r.width * planes.r.height; i++) {
        rgb[i * 4] = linearToSrgb(planes.r.data[i]) * 255;
        rgb[i * 4 + 1] = linearToSrgb(planes.g.data[i]) * 255;
        rgb[i * 4 + 2] = linearToSrgb(planes.b.data[i]) * 255;
        rgb[i * 4 + 3] = 255; // alpha is always full opaque (1.0)
    }
    return rgb;
};

export const getPixel = (plane: Plane, x: number, y: number) => plane.data[y * plane.width + x];

