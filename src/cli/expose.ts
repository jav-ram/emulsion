import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { planesToRgba, rgbaToPlanes } from "../core/plane";
import { parseStock } from "../core/stock";
import { exposeLayer, layerResponse } from "../core/spectral";

export const expose = async (input: string, stockPath: string, output: string) => {
  const film = parseStock(await readFile(stockPath, "utf8"));
  const img = await sharp(input)
    .rotate()
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });;
  const planes = rgbaToPlanes(new Uint8ClampedArray(img.data), img.info.width, img.info.height);
  const response = layerResponse(film.layers[0].sensitivity);
  const exposure = exposeLayer(planes, response);
  const gray = planesToRgba({ r: exposure, g: exposure, b: exposure });
  await sharp(gray, {
    raw: { width: img.info.width, height: img.info.height, channels: 4 },
  }).toFile(output);
};