import { collectionProfile, METRICS, type PhotoAnalysis } from "./analysis.ts";
import { squaredLabDistance } from "./color.ts";
import { seededRandom } from "./palette.ts";

export const PARTICLE_COUNT = 9600;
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

  const winding = 1.15 + 2.8 * mean.saturation;
  const opening = 45 + 155 * Math.min(1, mean.contrast + deviation.brightness);
  const phase = (random() - 0.5) * 1.4 + mean.warmth / 125;
  const groups = palette.map(({ lab: [lightness, a, b], hex }, i) => {
    const { weight, residual } = variation[i];
    const dispersion = 7 + Math.min(35, weight ? Math.sqrt(residual / weight) : 0);
    const cx = 600 + a * 2.25 + (lightness - 50) * 1.8;
    const cy = 260 - b * 1.24 - (lightness - 50) * 0.65;
    const twist = phase + a / 95 - b / 130;
    const reach = 155 + 135 * Math.sqrt(palette[i].proportion);
    const particles = new Float32Array(counts[i] * 3);
    for (let j = 0; j < particles.length; j += 3) {
      const t = (random() + random() + random()) / 3 * 2 - 1;
      const strand = Math.floor(random() * 11) - 5;
      const angle = twist + t * winding + strand * 0.026;
      const radius = (0.24 + 0.76 * Math.abs(t)) * reach;
      const scatter = dispersion * (0.55 + Math.abs(t));
      particles[j] = 600 + 1.48 * (cx - 600 + Math.cos(angle) * radius * Math.sign(t) + (random() - random()) * scatter);
      particles[j + 1] = 260 + 1.48 * (cy - 260 + Math.sin(angle) * radius * 0.53 * Math.sign(t)
        + Math.sin(Math.PI * t) * opening * 0.36 + strand * 2.5 + (random() - random()) * scatter);
      particles[j + 2] = 0.57 + random() ** 2 * 1.28;
    }
    return { hex, particles };
  });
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
  return { profile, groups };
}

export type Fingerprint = NonNullable<ReturnType<typeof generateFingerprint>>;
