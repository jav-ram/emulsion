// Step 2. Curves over wavelength, RGB -> spectrum, exposure of each layer.
import _ from "lodash";
import type { Sensitivity } from "../stock";
import { createPlane, type RGBAPlanes } from "../plane";

type Point = [number, number];
type RGB = { r: number, g: number, b: number }

const linearInterpolate = (x1: number, y1: number, x2: number, y2: number): (x: number) => number => {
    return (x: number) => {
        return y1 + (x - x1) * (y2 - y1) / (x2 - x1);
    };
};

export const sampleCurve = (points: Point[], nm: number): number => {
    const sortedPoints = _.sortBy(points, (point) => point[0]);
    const luckyMatch = _.find(sortedPoints, (point) => point[0] === nm);
    if (luckyMatch) {
        return luckyMatch[1];
    }

    const higherIndex = _.findIndex(sortedPoints, (point) => point[0] > nm);
    const lowerIndex = higherIndex - 1;

    // edge cases
    if (lowerIndex < 0 || lowerIndex === sortedPoints.length - 1) {
        // return 0 if the wavelength is outside the range of the curve
        return 0;
    }

    const lower = sortedPoints[lowerIndex];
    const higher = sortedPoints[higherIndex];

    const linearFn = linearInterpolate(lower[0], lower[1], higher[0], higher[1]);
    
    return linearFn(nm);
};

export const layerResponse = (sensitivity: Sensitivity[]): RGB => {
    const range = 350;
    const response = {
        r: 0,
        g: 0,
        b: 0,
    };
    
    for (let nm = 380; nm < 730; nm++) {
        const sensitivityValue = sampleCurve(sensitivity, nm);
        if (nm < 490) {
            response.b += sensitivityValue;
        } else if (nm < 580) {
            response.g += sensitivityValue;
        } else {
            response.r += sensitivityValue;
        }
    }


    return {
        r: response.r / range,
        g: response.g / range,
        b: response.b / range,
    };
}

export const exposeLayer = (planes: RGBAPlanes, response: RGB) => {
    const exposure = createPlane(planes.r.width, planes.r.height);

    for (let i = 0; i < exposure.data.length; i++) {
        exposure.data[i] =
        // exposure = red × film's red weight + green × film's green weight + blue × film's blue weight
        planes.r.data[i] * response.r +
        planes.g.data[i] * response.g +
        planes.b.data[i] * response.b;
    }
    return exposure;
}

