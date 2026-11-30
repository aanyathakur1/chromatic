import { seededRandom } from "../../src/domain/palette.ts";

export const sizes = [6, 9, 12, 18, 24];
export const trialSeeds = [42, ...Array.from({ length: 29 }, (_, i) => 5100 + i)];
export const families = ["homogeneous", "diverse", "monochromatic", "mixed"] as const;
export type Family = typeof families[number];

type RGB = [number, number, number];
const colors: RGB[] = [
  [205, 46, 53], [37, 97, 202], [201, 165, 30], [43, 148, 65],
  [155, 50, 173], [42, 158, 165], [210, 105, 38], [157, 134, 192],
];

export function synthetic(family: Family, index: number) {
  const random = seededRandom(5200 + index);
  const base: RGB = family === "monochromatic" ? [58 + index * 6, 58 + index * 6, 58 + index * 6] :
    family === "homogeneous" || (family === "mixed" && index % 2 === 0) ?
      [132 + index % 8, 110 + index % 5, 96 + index % 4] : colors[index % colors.length];
  const noise = family === "homogeneous" ? 13 : 38 + index % 5 * 6;
  const pixels = new Uint8ClampedArray(128 * 96 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    const band = (i / 4 % 128 < 48 + index % 25 ? -0.4 : 0.6) + (random() - 0.5) * 0.16;
    pixels.set([...base.map((channel) => channel + noise * band), 255], i);
  }
  return pixels;
}

export function transform(pixels: Uint8ClampedArray, effect: string, value = 0) {
  const result = pixels.slice();
  for (let i = 0; i < pixels.length; i += 4) {
    const gray = .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
    for (let k = 0; k < 3; k++) {
      const color = pixels[i + k];
      switch (effect) {
        case "brightness": result[i + k] = color + value; break;
        case "saturation": result[i + k] = gray + value * (color - gray); break;
        case "temperature": result[i + k] = color + (1 - k) * value; break;
        case "grayscale": result[i + k] = gray; break;
        case "contrast": result[i + k] = 128 + value * (color - 128); break;
        case "reverse":
          result[i + k] = pixels[pixels.length - 4 - i + k];
          result[i + 3] = pixels[pixels.length - 1 - i];
          break;
      }
    }
  }
  return result;
}
