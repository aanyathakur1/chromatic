import { collectionProfile, METRICS, type CollectionProfile, type PhotoAnalysis } from "./analysis.ts";
import { squaredLabDistance, type Lab } from "./color.ts";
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

type LowerTriangle = [number, number, number, number, number, number];

function subtract(a: Lab, b: Lab): Lab {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function localShapes(profile: CollectionProfile, analyses: readonly PhotoAnalysis[], floor: number) {
  const { palette } = profile;
  const moments = palette.map(() => ({ mass: 0, values: [0, 0, 0, 0, 0, 0] as LowerTriangle,
    sources: [] as Source[] }));
  for (const { palette: photoPalette } of analyses) {
    for (const { lab, proportion } of photoPalette) {
      let index = 0;
      let distance = Infinity;
      for (const [i, center] of palette.entries()) {
        const candidate = squaredLabDistance(lab, center.lab);
        if (candidate < distance) {
          index = i;
          distance = candidate;
        }
      }
      const [l, a, b] = subtract(lab, palette[index].lab);
      const moment = moments[index];
      const { values } = moment;
      moment.mass += proportion;
      moment.sources.push({ offset: [l, a, b], end: moment.mass });
      values[0] += proportion * l * l;
      values[1] += proportion * a * l;
      values[2] += proportion * a * a;
      values[3] += proportion * b * l;
      values[4] += proportion * b * a;
      values[5] += proportion * b * b;
    }
  }

  // Lower-triangular square root of the regularized weighted second moment.
  return moments.map(({ mass, values, sources }, index) => {
    const [ll, al, aa, bl, ba, bb] = values.map((value) => value * 1.4 / (mass || 1));
    const baseline = floor * (0.85 + 0.35 * Math.cbrt(palette[index].proportion));
    const diagonal = baseline ** 2;
    const x = Math.sqrt(ll + diagonal);
    const yx = al / x;
    const y = Math.sqrt(aa + diagonal - yx * yx);
    const zx = bl / x;
    const zy = (ba - zx * yx) / y;
    const z = Math.sqrt(bb + diagonal - zx * zx - zy * zy);
    return { mass, sources, factor: [x, yx, y, zx, zy, z] as LowerTriangle };
  });
}

// Fixed oblique camera. Horizontal gain gives chromatic separation more
// room on the wide plate. Positive, bounded perspective encodes depth.
function project(l: number, a: number, b: number) {
  const x = 0.6 * a + 0.8 * b;
  const depth = -0.8 * a + 0.6 * b;
  // Smooth bounded shear gives the projected layers curvature.
  const y = -0.87 * l + 0.49 * depth + 8 * Math.tanh(x / 28) * Math.tanh(l / 22);
  const z = 0.49 * l + 0.87 * depth;
  const perspective = 1 + 0.22 * Math.tanh(z / 44);
  return [8.2 * x * perspective, 5.8 * y * perspective, z];
}

type Source = { offset: Lab; end: number };

function sourceOffset(sources: Source[], quantile: number): Lab {
  let low = 0;
  let high = sources.length - 1;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (quantile < sources[middle].end) high = middle;
    else low = middle + 1;
  }
  return sources[low]?.offset ?? [0, 0, 0];
}

function sculptPalette(profile: CollectionProfile, analyses: readonly PhotoAnalysis[]) {
  const { palette, mean, deviation } = profile;
  const centroid: Lab = [0, 0, 0];
  for (const { lab, proportion } of palette) {
    for (let axis = 0; axis < 3; axis++) centroid[axis] += lab[axis] * proportion;
  }
  const counts = allocateParticles(palette.map(({ proportion }) => proportion));
  const floor = 6 + 6 * mean.contrast + 8 * deviation.brightness + 0.08 * deviation.warmth;
  const shapes = localShapes(profile, analyses, floor);

  const groups = palette.map(({ hex, lab }, index) => {
    const [l, a, b] = subtract(lab, centroid);
    const { factor: [ll, al, aa, bl, ba, bb], mass, sources } = shapes[index];
    // Reuse the same sample sequence across swatches and profiles. Small
    // measurement changes need not reshuffle every particle.
    const random = seededRandom(42);
    const particles = new Float32Array(counts[index] * 3);
    for (let i = 0; i < particles.length; i += 3) {
      const polar = 2 * random() - 1;
      const azimuth = 2 * Math.PI * random();
      const equator = Math.sqrt(1 - polar * polar);
      const layer = random();
      const core = Math.cbrt(random());
      const radius = layer < 0.34
        ? 0.88 + 0.29 * polar * Math.sin(2 * azimuth) + 0.09 * core
        : core * 1.24;
      const u = radius * equator * Math.cos(azimuth);
      const v = radius * equator * Math.sin(azimuth);
      const w = radius * polar;

      // Keep source lobes and warp the covariance field with low-order
      // cross terms. Neighboring lobes overlap where their volumes meet.
      const [sl, sa, sb] = sourceOffset(sources, random() * mass);
      const dl = 1.22 * sl + 0.68 * ll * (u + 0.56 * v * w);
      const da = 1.22 * sa + 0.68 * (al * u + aa * (v + 0.65 * (u * u - w * w)));
      const db = 1.22 * sb + 0.68 * (bl * u + ba * v + bb * (w + 0.52 * u * v));
      const [x, y, depth] = project(l + dl, a + da, b + db);
      particles[i] = x;
      particles[i + 1] = y;
      particles[i + 2] = 0.75 + 0.9 * random() ** 2 + 0.68 * (1 + Math.tanh(depth / 28)) / 2;
    }
    return { hex, particles };
  });

  // Center the projected bounds. Keep a common scale unless the artwork would clip.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { particles } of groups) {
    for (let i = 0; i < particles.length; i += 3) {
      minX = Math.min(minX, particles[i]);
      minY = Math.min(minY, particles[i + 1]);
      maxX = Math.max(maxX, particles[i]);
      maxY = Math.max(maxY, particles[i + 1]);
    }
  }
  const scale = Math.min(1, (FINGERPRINT_WIDTH - 56) / (maxX - minX),
    (FINGERPRINT_HEIGHT - 56) / (maxY - minY));
  for (const { particles } of groups) {
    for (let i = 0; i < particles.length; i += 3) {
      particles[i] = FINGERPRINT_WIDTH / 2 + scale * (particles[i] - (minX + maxX) / 2);
      particles[i + 1] = FINGERPRINT_HEIGHT / 2 + scale * (particles[i + 1] - (minY + maxY) / 2);
    }
  }
  return groups;
}

export function generateFingerprint(analyses: readonly PhotoAnalysis[]) {
  // Canonicalize before seeded clustering and accumulation. Metadata never enters the model.
  const entries = analyses.map(({ palette, metrics }) => ({
    signature: JSON.stringify([METRICS.map((metric) => metrics[metric]),
      palette.map(({ lab, proportion }) => [...lab, proportion])]),
    analysis: { palette, metrics },
  })).sort((a, b) => a.signature < b.signature ? -1 : Number(a.signature > b.signature));
  const ordered = entries.map(({ analysis }) => analysis);
  const profile = collectionProfile(ordered);
  if (!profile?.palette.length) return null;

  const groups = sculptPalette(profile, ordered);
  const { palette } = profile;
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
  return { profile, groups, background };
}

export type Fingerprint = NonNullable<ReturnType<typeof generateFingerprint>>;
