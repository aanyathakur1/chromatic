import type { CollectionProfile, Metric } from "./analysis.ts";

const scales = {
  brightness: { low: 0.35, high: 0.65, readings: ["dark", "in the midtones", "bright"] },
  saturation: { low: 0.25, high: 0.55, readings: ["muted", "moderately saturated", "vivid"] },
  contrast: { low: 0.25, high: 0.6, readings: ["soft", "moderate", "dramatic"] },
};

export function metricReading(metric: Metric, { mean, deviation, count }: CollectionProfile) {
  const average = mean[metric];
  let reading: string;
  if (metric === "warmth") {
    // Absolute Lab b* thresholds distinguish near-neutral from mild and stronger biases.
    const magnitude = Math.abs(average);
    const direction = average < 0 ? "blue" : "yellow";
    reading = magnitude <= 5 ? "Nearly neutral along blue–yellow."
      : `Leans ${magnitude <= 15 ? "slightly " : ""}toward ${direction}.`;
  } else {
    const { low, high, readings } = scales[metric];
    const tone = readings[average < low ? 0 : average > high ? 2 : 1];
    reading = metric === "contrast" ? `Contrast is ${tone} on average.`
      : metric === "saturation" ? `Colors are ${tone} on average.`
        : `Average brightness sits ${tone === "in the midtones" ? tone : `toward the ${tone} end`}.`;
  }
  if (count < 2) return reading;
  // Fractional metrics use population SD in normalized units. Warmth uses raw b*.
  if (deviation[metric] <= (metric === "warmth" ? 5 : 0.08)) return `${reading} Fairly consistent across photos.`;
  if (deviation[metric] >= (metric === "warmth" ? 12 : 0.15)) return `${reading} Varies widely across photos.`;
  return `${reading} Some variation across photos.`;
}
