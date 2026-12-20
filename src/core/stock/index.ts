// Step 1. Film stock files: types, YAML parsing, validation.
//
// The schemas below are the single source of truth: Zod checks a parsed YAML
// file against them and fills in defaults, and the TypeScript types come from
// them (z.infer), so the checks and the types can never disagree.
// strictObject rejects fields it doesn't know, so a typo like `scaterUm` is an
// error instead of being silently ignored.
import { parse } from "yaml";
import { z } from "zod";

// Grain is a small particle of silver halide that can develop into a visible image.
const GrainSchema = z.strictObject({
    // average radius, in micrometers (1000 um = 1 mm)
    radiusUm: z.number().positive(),
    // how much sizes vary; 0 = all the same size
    radiusSpread: z.number().min(0),
    // grains per square micrometer of film
    perUm2: z.number().positive(),
    // photons a grain must catch before it develops
    threshold: z.number().positive(),
});

// Sensitivity is the sensitivity of the emulsion to a given wavelength of light:
// [wavelength in nanometers, sensitivity from 0 to 1].
const SensitivitySchema = z.tuple([z.number(), z.number()]);

const isAscending = (points: [number, number][]) =>
    points.every((point, i) => i === 0 || point[0] > points[i - 1][0]);

// Layer is a single layer of the stock.
const LayerSchema = z.strictObject({
    type: z.literal("emulsion"),
    name: z.string().min(1),
    sensitivity: z
        .array(SensitivitySchema)
        .refine(isAscending, "sensitivity wavelengths must be in ascending order"),
    // how far light spreads sideways inside this layer, in micrometers
    scatterUm: z.number().min(0).default(0),
    grains: z.array(GrainSchema),
});

// Light that bounces off the back of the film and lands again, spread wide.
const HalationSchema = z.strictObject({
    // how far the bounce spreads, in micrometers
    radiusUm: z.number().min(0),
    // how much light comes back; 0 = none
    strength: z.number().min(0),
});

const StockSchema = z.strictObject({
    name: z.string().min(1),
    iso: z.number().positive(),
    halation: HalationSchema.default({ radiusUm: 0, strength: 0 }),
    layers: z.array(LayerSchema).min(1),
});

export type Grain = z.infer<typeof GrainSchema>;
export type Sensitivity = z.infer<typeof SensitivitySchema>;
export type Layer = z.infer<typeof LayerSchema>;
export type Halation = z.infer<typeof HalationSchema>;
export type Stock = z.infer<typeof StockSchema>;

export const parseStock = (input: string): Stock => {
    const result = StockSchema.safeParse(parse(input));
    if (!result.success) {
        throw new Error(`Invalid film stock:\n${z.prettifyError(result.error)}`);
    }
    return result.data;
};
