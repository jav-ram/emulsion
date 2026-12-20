// Step 1. Film stock files: types, YAML parsing, `extends`, validation.
import {parse} from "yaml";

export interface Stock {
    name: string;
    iso: number;
    layers: Layer[];
}

// Layer is a single layer of the stock.
export interface Layer {
    type: "emulsion";
    name: string;
    scatterUm: number;
    sensitivity: Sensitivity[];
    grains: Grain[];
}

// Sensitivity is the sensitivity of the emulsion to a given wavelength of light.
export type Sensitivity = [number, number];

// Grain is a small particle of silver halide that can develop into a visible image.
type Grain = {
    // average radius, in micrometers (1000 um = 1 mm)
    radiusUm: number;
    // how much sizes vary; 0 = all the same size
    radiusSpread: number;
    // grains per square micrometer of film
    perUm2: number;
    // photons a grain must catch before it develops
    threshold: number;
};

export const parseStock = (input: string): Stock => {
    const stock = parse(input) as Stock;
    validateStock(stock);
    return stock;
};


const validateStock = (stock: Stock) => {
    // validate configuration
    if (!stock.name) {
        throw new Error("Stock name is required");
    }
    if (!stock.iso) {
        throw new Error("Stock iso is required");
    }
    if (!stock.layers) {
        throw new Error("Stock layers are required");
    }
    // validate values
    if (stock.iso <= 0 || typeof stock.iso !== "number") {
        throw new Error("Stock iso must be greater than 0");
    }
    if (!Array.isArray(stock.layers)) {
        throw new Error("layers is missing or not an array");
    }
    if (stock.layers.length === 0) {
        throw new Error("Stock layers must be at least 1");
    }


    for (const layer of stock.layers) {
        if (!Array.isArray(layer.sensitivity)) {
            throw new Error("sensitivity is missing or not an array");
        }
        // validate sensitivity
        for (let i = 1; i < layer.sensitivity.length; i++) {
          const previous = layer.sensitivity[i - 1][0];
          const current = layer.sensitivity[i][0];
          // throw if current isn't bigger than previous
          if (current <= previous) {
            throw new Error("sensitivity wavelengths must be in ascending order");
          }
        }

        if (!Array.isArray(layer.grains)) {
            throw new Error("grains is missing or not an array");
        }

        if (layer.scatterUm === undefined) {
            layer.scatterUm = 0;
        }

        if (typeof layer.scatterUm !== "number" || layer.scatterUm < 0) {
            throw new Error("scatterUm must be a positive number");
        }

        // throw if radiusUm isn't above 0 (same trick as iso)
        for (const grain of layer.grains) {
            if (grain.radiusUm <= 0 || typeof grain.radiusUm !== "number") {
                throw new Error("Grain radiusUm must be greater than 0");
            }
        }
      }
};
