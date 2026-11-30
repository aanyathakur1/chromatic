import { rgbToLab } from "./color.ts";
import { clusterPalette, type Swatch, type WeightedColor } from "./palette.ts";

export const METRICS = ["brightness", "saturation", "contrast", "warmth"] as const;
export type Metric = typeof METRICS[number];
export type Metrics = Record<Metric, number>;
export type PhotoAnalysis = { palette: Swatch[]; metrics: Metrics };
export type CollectionProfile = { palette: Swatch[]; mean: Metrics; deviation: Metrics; count: number };

const PALETTE_SAMPLES = 2048;

function paletteSamples(pixels: WeightedColor[]) {
  if (pixels.length <= PALETTE_SAMPLES) return pixels;
  // Split cumulative alpha mass into equal strata and represent each at its midpoint.
  const total = pixels.reduce((sum, { weight }) => sum + weight, 0);
  const sampled: WeightedColor[] = [];
  let index = 0;
  let cumulative = pixels[0].weight;
  for (let i = 0; i < PALETTE_SAMPLES; i++) {
    const midpoint = (i + 0.5) * total / PALETTE_SAMPLES;
    while (cumulative <= midpoint) cumulative += pixels[++index].weight;
    const last = sampled.at(-1);
    if (last?.lab === pixels[index].lab) last.weight++;
    else sampled.push({ lab: pixels[index].lab, weight: 1 });
  }
  return sampled;
}

function tonalContrast(pixels: WeightedColor[], total: number) {
  const ordered = [...pixels].sort((a, b) => a.lab[0] - b.lab[0]);
  function percentile(tenths: number) {
    let cumulative = 0;
    for (const { lab, weight } of ordered) {
      cumulative += weight;
      if (cumulative * 10 >= tenths * total) return lab[0];
    }
    return ordered[ordered.length - 1].lab[0];
  }
  return (percentile(9) - percentile(1)) / 100;
}

// Input is unpremultiplied, encoded sRGB Canvas RGBA. Metrics use every
// nontransparent downsampled pixel. Canonical RGB order fixes accumulation,
// palette sampling, and the traversal used by seeded clustering.
export function analyzePixels(rgba: Uint8ClampedArray): PhotoAnalysis {
  const histogram = new Map<number, number>();
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3];
    if (!alpha) continue;
    const color = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
    histogram.set(color, (histogram.get(color) ?? 0) + alpha);
  }

  const pixels: WeightedColor[] = [];
  let lightness = 0;
  let saturation = 0;
  let warmth = 0;
  let total = 0;
  for (const color of Array.from(histogram.keys()).sort((a, b) => a - b)) {
    // Integer alpha weights add exactly at the supported sample size.
    const weight = histogram.get(color)!;
    const r = color >> 16;
    const g = (color >> 8) & 255;
    const b = color & 255;
    const lab = rgbToLab([r, g, b]);
    const max = Math.max(r, g, b);
    const hsvSaturation = max ? (max - Math.min(r, g, b)) / max : 0;
    lightness += lab[0] * weight;
    saturation += hsvSaturation * weight;
    warmth += lab[2] * weight;
    total += weight;
    pixels.push({ lab, weight });
  }

  if (!total) throw new Error("This photograph has no visible pixels.");
  return {
    palette: clusterPalette(paletteSamples(pixels)),
    metrics: {
      brightness: lightness / (100 * total),
      saturation: saturation / total,
      contrast: tonalContrast(pixels, total),
      warmth: warmth / total,
    },
  };
}

export function collectionProfile(photos: PhotoAnalysis[]): CollectionProfile | null {
  const count = photos.length;
  if (!count) return null;
  const mean: Metrics = { brightness: 0, saturation: 0, contrast: 0, warmth: 0 };
  const deviation = { ...mean };
  for (const metric of METRICS) {
    mean[metric] = photos.reduce((sum, { metrics }) => sum + metrics[metric], 0) / count;
    deviation[metric] = Math.sqrt(photos.reduce((sum, { metrics }) =>
      sum + (metrics[metric] - mean[metric]) ** 2, 0) / count);
  }
  const palette = clusterPalette(photos.flatMap(({ palette }) =>
    palette.map(({ lab, proportion }) => ({ lab, weight: proportion / count }))));
  return { palette, mean, deviation, count };
}
