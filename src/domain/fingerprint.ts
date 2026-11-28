import { collectionProfile, METRICS, type PhotoAnalysis } from "./analysis.ts";
import { squaredLabDistance } from "./color.ts";
import { seededRandom } from "./palette.ts";

export const PARTICLE_COUNT = 24000;
export const FINGERPRINT_WIDTH = 1200;
export const FINGERPRINT_HEIGHT = 520;

export function allocateParticles(weights: number[], count = PARTICLE_COUNT) {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (!total) return weights.map(() => 0);
  const quotas = weights.map((weight) => weight / total * count);
  const allocation = quotas.map(Math.floor);
  const remaining = count - allocation.reduce((sum, value) => sum + value, 0);
  const order = quotas.map((_, i) => i).sort((a, b) =>
    (quotas[b] - allocation[b]) - (quotas[a] - allocation[a]) || a - b);
  for (const i of order.slice(0, remaining)) allocation[i]++;
  return allocation;
}

export function generateFingerprint(analyses: readonly PhotoAnalysis[]) {
  // Canonicalize before seeded clustering and accumulation. Metadata never enters the model.
  const entries = analyses.map(({ palette, metrics }) => ({
    signature: JSON.stringify([METRICS.map((metric) => metrics[metric]),
      palette.map(({ lab, proportion }) => [...lab, proportion])]),
    analysis: { palette, metrics },
  })).sort((a, b) => a.signature < b.signature ? -1 : Number(a.signature > b.signature));
  const profile = collectionProfile(entries.map(({ analysis }) => analysis));
  if (!profile?.palette.length) return null;

  let seed = 2166136261;
  for (const { signature } of entries) {
    for (let i = 0; i < signature.length; i++) seed = Math.imul(seed ^ signature.charCodeAt(i), 16777619);
  }
  const random = seededRandom(seed >>> 0);
  const { palette, mean, deviation } = profile;
  const counts = allocateParticles(palette.map(({ proportion }) => proportion));
  const variation = palette.map(() => ({ weight: 0, residual: 0 }));
  for (const { analysis } of entries) {
    for (const { lab, proportion } of analysis.palette) {
      let nearest = 0;
      let distance = Infinity;
      palette.forEach((swatch, i) => {
        const squared = squaredLabDistance(lab, swatch.lab);
        if (squared < distance) {
          nearest = i;
          distance = squared;
        }
      });
      variation[nearest].weight += proportion;
      variation[nearest].residual += proportion * distance;
    }
  }

  const center = palette.reduce(([lightness, a, b], swatch) => [
    lightness + swatch.lab[0] * swatch.proportion,
    a + swatch.lab[1] * swatch.proportion,
    b + swatch.lab[2] * swatch.proportion,
  ], [0, 0, 0]);
  const colorSpread = Math.sqrt(palette.reduce((sum, swatch) =>
    sum + swatch.proportion * squaredLabDistance(swatch.lab, [center[0], center[1], center[2]]), 0));
  const spread = Math.min(1, colorSpread / 50);
  const phase = (random() - 0.5) * 0.55 + mean.warmth / 23;
  const frequency = 0.72 + mean.saturation * 0.52 + Math.min(0.65, deviation.warmth / 23);
  const shoulder = Math.max(-1, Math.min(1, mean.warmth / 14));
  const turn = 1.0 + 3.9 * mean.saturation;
  const lift = 37 + 104 * mean.contrast + 112 * deviation.brightness;
  const groups = palette.map(({ lab: [lightness, a, b], hex, proportion }, i) => {
    const { weight, residual } = variation[i];
    const dispersion = Math.min(35, weight ? Math.sqrt(residual / weight) : 0);
    const offsetX = (a - center[1]) * 2.2 + (lightness - center[0]) * 1.45;
    const offsetY = (center[2] - b) * 1.65;
    const reach = 360 + 150 * Math.sqrt(proportion);
    const breadth = 34 + 132 * spread + 90 * deviation.contrast + 0.8 * dispersion;
    const particles = new Float32Array(counts[i] * 3);
    for (let j = 0; j < particles.length; j += 3) {
      // Longitudinal samples cover the whole ribbon. Cross-sections alternate
      // between soft fill and tightly spaced fibers to reveal folds in projection.
      const t = (random() + random() * 0.2) / 0.6 - 1;
      const strand = random() * 2 - 1;
      const fiber = random() < 0.8 ? Math.round(strand * 22) / 22 : strand;
      const across = fiber + (random() - 0.5) * 0.028;
      const taper = Math.max(0, 1 - t * t) ** 0.65;
      const twist = phase + t * turn + (b - center[2]) / 70 + across * (0.8 + spread);
      const fold = Math.cos(twist);
      const radius = taper * breadth * across;
      const bend = Math.sin(t * Math.PI * frequency + phase)
        + 0.5 * shoulder * Math.cos(t * 2.2) * taper;
      const sweep = t * reach + 96 * Math.sin(Math.PI * t + phase) * taper * shoulder;
      particles[j] = 600 + sweep + offsetX * (0.6 + 0.4 * taper)
        + radius * Math.sin(twist) * 0.83;
      particles[j + 1] = 260 + bend * lift + offsetY * (0.65 + 0.35 * taper)
        + radius * fold + 22 * taper * across * across * Math.sin(twist);
      // A small mark encodes the back of a fold and a stronger mark its crest.
      particles[j + 2] = 0.64 + random() ** 2 * 1.5 + 0.62 * (1 + fold) / 2;
    }
    return { hex, particles };
  });
  // Pick an achromatic substrate by coverage-weighted lightness contrast.
  // The measured swatches are still the only particle colors.
  const paperContrast = palette.reduce((sum, swatch) =>
    sum + swatch.proportion * Math.abs(94 - swatch.lab[0]), 0);
  const inkContrast = palette.reduce((sum, swatch) =>
    sum + swatch.proportion * Math.abs(swatch.lab[0] - 9), 0);
  const lightCoverage = palette.reduce((sum, swatch) =>
    sum + (swatch.lab[0] >= 54 ? swatch.proportion : 0), 0);
  const darkCoverage = palette.reduce((sum, swatch) =>
    sum + (swatch.lab[0] <= 26 ? swatch.proportion : 0), 0);
  const background = lightCoverage >= 0.18 && darkCoverage >= 0.18 ? "#353535"
    : paperContrast >= inkContrast ? "#f3f2ee" : "#191919";
  // Fit exceptional Lab extrema into the plate with one uniform transform.
  let extent = 1;
  for (const { particles } of groups) {
    for (let i = 0; i < particles.length; i += 3) {
      extent = Math.max(extent, Math.abs(particles[i] - 600) / 576, Math.abs(particles[i + 1] - 260) / 236);
    }
  }
  if (extent > 1) {
    for (const { particles } of groups) {
      for (let i = 0; i < particles.length; i += 3) {
        particles[i] = 600 + (particles[i] - 600) / extent;
        particles[i + 1] = 260 + (particles[i + 1] - 260) / extent;
      }
    }
  }
  return { profile, groups, background };
}

export type Fingerprint = NonNullable<ReturnType<typeof generateFingerprint>>;
