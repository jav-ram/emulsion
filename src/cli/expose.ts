import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { planesToRgba, rgbaToPlanes } from "../core/plane";
import { parseStock } from "../core/stock";
import { exposeLayer, layerResponse } from "../core/spectral";
import { blurPlane, halation, umToPixels } from "../core/optics";

export const expose = async (input: string, stockPath: string, output: string) => {
  const film = parseStock(await readFile(stockPath, "utf8"));
  const img = await sharp(input)
    .rotate()
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const planes = rgbaToPlanes(img.data, img.info.width, img.info.height);
  const layer = film.layers[0];
  const response = layerResponse(layer.sensitivity);
  const scatterSigma = umToPixels(layer.scatterUm, img.info.width, img.info.height);
  const halationSigma = umToPixels(film.halation.radiusUm, img.info.width, img.info.height);
  const exposure = blurPlane(exposeLayer(planes, response), scatterSigma);
  const halated = halation(exposure, halationSigma, film.halation.strength);
  const gray = planesToRgba({ r: halated, g: halated, b: halated });
  await sharp(gray, {
    raw: { width: img.info.width, height: img.info.height, channels: 4 },
  }).toFile(output);
};