import { describe, expect, test } from "vitest";
import { blurPlane, gaussianKernel, halation, umToPixels } from "./index";
import { createPlane, getPixel, type Plane } from "../plane";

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

// blurPlane(plane, sigma, reach = 3) returns a NEW blurred Plane, same size.
// - blur rows with gaussianKernel(sigma, reach), then blur columns of that result
// - outside the image, use the nearest edge pixel (clamp the coordinate)
// - the input plane is never changed

// A plane with every pixel 0 except the given [x, y, value] points.
const planeWith = (width: number, height: number, points: [number, number, number][] = []): Plane => {
    const plane = createPlane(width, height);
    for (const [x, y, value] of points) plane.data[y * width + x] = value;
    return plane;
};

const total = (plane: Plane) => plane.data.reduce((a, b) => a + b, 0);

// gaussianKernel(1) is [k3, k2, k1, k0, k1, k2, k3]
const k0 = 0.39905;
const k1 = 0.242036;
const k2 = 0.054006;
const k3 = 0.004433;

describe("blurPlane", () => {
    test("returns a new plane of the same size and leaves the input alone", () => {
        const input = planeWith(9, 5, [[4, 2, 1]]);
        const before = Array.from(input.data);
        const output = blurPlane(input, 1);
        expect(output).not.toBe(input);
        expect(output.data).not.toBe(input.data);
        expect(output.width).toBe(9);
        expect(output.height).toBe(5);
        expect(output.data).toHaveLength(45);
        expect(Array.from(input.data)).toEqual(before);
    });

    test("sigma 0 returns a copy with the same values", () => {
        const input = planeWith(4, 3, [[1, 1, 0.7], [3, 2, 0.2]]);
        const output = blurPlane(input, 0);
        expect(output.data).not.toBe(input.data);
        expect(Array.from(output.data)).toEqual(Array.from(input.data));
    });

    test("a flat plane stays flat, edges included", () => {
        const input = createPlane(10, 7);
        input.data.fill(0.5);
        const output = blurPlane(input, 2);
        for (const value of output.data) expect(value).toBeCloseTo(0.5, 5);
    });

    test("a dot spreads into a round blob: kernel times kernel", () => {
        const output = blurPlane(planeWith(21, 21, [[10, 10, 1]]), 1);
        expect(getPixel(output, 10, 10)).toBeCloseTo(k0 * k0, 5);
        expect(getPixel(output, 11, 10)).toBeCloseTo(k1 * k0, 5);
        expect(getPixel(output, 10, 9)).toBeCloseTo(k0 * k1, 5);
        expect(getPixel(output, 11, 11)).toBeCloseTo(k1 * k1, 5);
        expect(getPixel(output, 8, 13)).toBeCloseTo(k2 * k3, 5);
        expect(getPixel(output, 6, 10)).toBe(0);
    });

    test("light is moved, not created or lost (away from the edges)", () => {
        const output = blurPlane(planeWith(30, 30, [[10, 12, 1], [18, 15, 0.5]]), 2);
        expect(total(output)).toBeCloseTo(1.5, 4);
    });

    test("a vertical line only spreads sideways (rows pass)", () => {
        const input = planeWith(11, 4, [0, 1, 2, 3].map((y): [number, number, number] => [5, y, 1]));
        const output = blurPlane(input, 1);
        for (let y = 0; y < 4; y++) {
            expect(getPixel(output, 5, y)).toBeCloseTo(k0, 5);
            expect(getPixel(output, 4, y)).toBeCloseTo(k1, 5);
            expect(getPixel(output, 7, y)).toBeCloseTo(k2, 5);
            expect(getPixel(output, 2, y)).toBeCloseTo(k3, 5);
        }
    });

    test("a horizontal line only spreads up and down (columns pass)", () => {
        const input = planeWith(4, 11, [0, 1, 2, 3].map((x): [number, number, number] => [x, 5, 1]));
        const output = blurPlane(input, 1);
        for (let x = 0; x < 4; x++) {
            expect(getPixel(output, x, 5)).toBeCloseTo(k0, 5);
            expect(getPixel(output, x, 6)).toBeCloseTo(k1, 5);
            expect(getPixel(output, x, 3)).toBeCloseTo(k2, 5);
            expect(getPixel(output, x, 8)).toBeCloseTo(k3, 5);
        }
    });

    test("width and height are not swapped on a non-square plane", () => {
        const output = blurPlane(planeWith(12, 5, [[9, 1, 1]]), 1);
        expect(getPixel(output, 9, 1)).toBeCloseTo(k0 * k0, 5);
        expect(getPixel(output, 10, 2)).toBeCloseTo(k1 * k1, 5);
        expect(getPixel(output, 1, 4)).toBe(0);
    });

    test("edges repeat the nearest pixel (clamp)", () => {
        // one row: [1, 0, 0, 0, 0]. Pixel 0 sees offsets -3..0 all land on x = 0.
        const output = blurPlane(planeWith(5, 1, [[0, 0, 1]]), 1);
        expect(getPixel(output, 0, 0)).toBeCloseTo(k3 + k2 + k1 + k0, 5);
        expect(getPixel(output, 1, 0)).toBeCloseTo(k3 + k2 + k1, 5);
        expect(getPixel(output, 2, 0)).toBeCloseTo(k3 + k2, 5);
        expect(getPixel(output, 3, 0)).toBeCloseTo(k3, 5);
        expect(getPixel(output, 4, 0)).toBe(0);
    });

    test("reach is passed on to the kernel", () => {
        // gaussianKernel(1, 1) is [0.274069, 0.451863, 0.274069]
        const output = blurPlane(planeWith(9, 9, [[4, 4, 1]]), 1, 1);
        expect(getPixel(output, 4, 4)).toBeCloseTo(0.451863 ** 2, 5);
        expect(getPixel(output, 6, 4)).toBe(0);
    });
});

// umToPixels(um, width, height, frameMm = 36) turns a size on the film into pixels.
// - the long side of the image is the long side of the film frame (36 mm for 35 mm film)
// - one pixel is (frameMm * 1000) / longSide micrometers
describe("umToPixels", () => {
    test("4000 px across 36 mm: one pixel is 9 um", () => {
        expect(umToPixels(9, 4000, 3000)).toBeCloseTo(1, 6);
        expect(umToPixels(18, 4000, 3000)).toBeCloseTo(2, 6);
        expect(umToPixels(4.5, 4000, 3000)).toBeCloseTo(0.5, 6);
    });

    test("uses the long side, so portrait photos match landscape", () => {
        expect(umToPixels(9, 3000, 4000)).toBeCloseTo(1, 6);
        expect(umToPixels(10, 4000, 6000)).toBeCloseTo(umToPixels(10, 6000, 4000), 6);
    });

    test("more pixels means the same film size covers more pixels", () => {
        expect(umToPixels(10, 6000, 4000)).toBeCloseTo(1.666667, 5);
        expect(umToPixels(36, 1000, 667)).toBeCloseTo(1, 6);
    });

    test("frameMm changes the film size (medium format 56 mm)", () => {
        expect(umToPixels(14, 4000, 4000, 56)).toBeCloseTo(1, 6);
        expect(umToPixels(9, 4000, 3000, 36)).toBeCloseTo(1, 6);
    });

    test("0 um is 0 px", () => {
        expect(umToPixels(0, 4000, 3000)).toBe(0);
    });
});

// halation(plane, sigma, strength, reach = 3) returns a NEW plane:
//   output = plane + strength * blurPlane(plane, sigma, reach)
// Light that went through the film bounces off the back and lands again, spread wide.
// The original light stays; the bounce is added on top.
describe("halation", () => {
    test("returns a new plane of the same size and leaves the input alone", () => {
        const input = planeWith(9, 5, [[4, 2, 1]]);
        const before = Array.from(input.data);
        const output = halation(input, 1, 0.5);
        expect(output.data).not.toBe(input.data);
        expect(output.width).toBe(9);
        expect(output.height).toBe(5);
        expect(Array.from(input.data)).toEqual(before);
    });

    test("strength 0 changes nothing", () => {
        const input = planeWith(6, 6, [[2, 3, 0.8], [5, 0, 0.1]]);
        expect(Array.from(halation(input, 3, 0).data)).toEqual(Array.from(input.data));
    });

    test("a dot keeps its light and gets a faint glow around it", () => {
        const output = halation(planeWith(21, 21, [[10, 10, 1]]), 1, 0.5);
        expect(getPixel(output, 10, 10)).toBeCloseTo(1 + 0.5 * k0 * k0, 5);
        expect(getPixel(output, 11, 10)).toBeCloseTo(0.5 * k1 * k0, 5);
        expect(getPixel(output, 12, 12)).toBeCloseTo(0.5 * k2 * k2, 5);
        expect(getPixel(output, 14, 10)).toBe(0);
    });

    test("adds strength times the light (away from the edges)", () => {
        const output = halation(planeWith(41, 41, [[20, 20, 1], [15, 22, 0.5]]), 3, 0.2);
        expect(total(output)).toBeCloseTo(1.5 * 1.2, 4);
    });

    test("sigma 0: the bounce lands in the same place", () => {
        const output = halation(planeWith(3, 3, [[1, 1, 0.5]]), 0, 0.1);
        expect(getPixel(output, 1, 1)).toBeCloseTo(0.55, 6);
        expect(getPixel(output, 0, 0)).toBe(0);
    });

    test("a flat plane gets uniformly brighter", () => {
        const input = createPlane(8, 6);
        input.data.fill(0.25);
        for (const value of halation(input, 2, 0.4).data) expect(value).toBeCloseTo(0.35, 5);
    });

    test("reach is passed on to the blur", () => {
        // gaussianKernel(1, 1) is [0.274069, 0.451863, 0.274069]
        const output = halation(planeWith(9, 9, [[4, 4, 1]]), 1, 1, 1);
        expect(getPixel(output, 4, 4)).toBeCloseTo(1 + 0.451863 ** 2, 5);
        expect(getPixel(output, 6, 4)).toBe(0);
    });
});
