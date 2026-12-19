import sharp from "sharp";
import { planesToRgba, rgbaToPlanes } from "../core/plane";

export const convert = async (input: string, output: string) => {
  // 1. open the file with sharp -> data, info
  // 2. data -> planes
  // 3. planes -> rgba
  // 4. save rgba with sharp
  const { data, info } = await sharp(input)
    .rotate()
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const planes = rgbaToPlanes(data, info.width, info.height);
  const rgba = planesToRgba(planes);
  await sharp(rgba, {
    raw: { width: info.width, height: info.height, channels: 4 },
  }).toFile(output);
};