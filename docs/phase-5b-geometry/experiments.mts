import { type CollectionProfile, type PhotoAnalysis } from "../../src/domain/analysis.ts";
import { squaredLabDistance, type Lab } from "../../src/domain/color.ts";
import { seededRandom } from "../../src/domain/palette.ts";
import { allocateParticles, FINGERPRINT_HEIGHT, FINGERPRINT_WIDTH } from "../../src/domain/fingerprint.ts";

export type GeometryModel = "clusters" | "interconnected" | "covariance";
type Shape = [number, number, number, number, number, number];

function subtract(a: Lab, b: Lab): Lab {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function localShapes(profile: CollectionProfile, analyses: readonly PhotoAnalysis[], floor: number) {
  const { palette } = profile;
  const moments = palette.map(() => ({ mass: 0, values: [0, 0, 0, 0, 0, 0] as Shape }));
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
      values[0] += proportion * l * l;
      values[1] += proportion * a * l;
      values[2] += proportion * a * a;
      values[3] += proportion * b * l;
      values[4] += proportion * b * a;
      values[5] += proportion * b * b;
    }
  }

  // Lower-triangular square root of the regularized weighted second moment.
  return moments.map(({ mass, values }, index) => {
    const [ll, al, aa, bl, ba, bb] = values.map((value) => value * 1.4 / (mass || 1));
    const baseline = floor * (0.85 + 0.35 * Math.cbrt(palette[index].proportion));
    const diagonal = baseline ** 2;
    const x = Math.sqrt(ll + diagonal);
    const yx = al / x;
    const y = Math.sqrt(aa + diagonal - yx * yx);
    const zx = bl / x;
    const zy = (ba - zx * yx) / y;
    const z = Math.sqrt(bb + diagonal - zx * zx - zy * zy);
    return [x, yx, y, zx, zy, z] as Shape;
  });
}

function project(l: number, a: number, b: number) {
  const x = 0.8 * a + 0.6 * b;
  const depth = -0.6 * a + 0.8 * b;
  // Smooth bounded shear gives the projected layers curvature.
  const y = -0.87 * l + 0.49 * depth + 8 * Math.tanh(x / 28) * Math.tanh(l / 22);
  const z = 0.49 * l + 0.87 * depth;
  const perspective = 1 + 0.22 * Math.tanh(z / 44);
  return [5.8 * x * perspective, 5.8 * y * perspective, z];
}

export function buildGeometry(profile: CollectionProfile, analyses: readonly PhotoAnalysis[],
  model: GeometryModel) {
  const { palette, mean, deviation } = profile;
  const centroid: Lab = [0, 0, 0];
  for (const { lab, proportion } of palette) {
    for (let i = 0; i < 3; i++) centroid[i] += lab[i] * proportion;
  }
  const offsets = palette.map(({ lab }) => subtract(lab, centroid));
  const counts = allocateParticles(palette.map(({ proportion }) => proportion));
  const floor = 6 + 6 * mean.contrast + 8 * deviation.brightness + 0.08 * deviation.warmth;
  const shapes = localShapes(profile, analyses, floor);

  const groups = palette.map(({ hex, lab, proportion }, index) => {
    const [l, a, b] = offsets[index];
    const random = seededRandom(20261128);
    const particles = new Float32Array(counts[index] * 3);
    const [ll, al, aa, bl, ba, bb] = shapes[index];
    const radius = floor * (0.75 + 0.85 * Math.cbrt(proportion));
    const neighbors = palette.map((other, i) => ({
      i, affinity: i === index ? 0 : Math.sqrt(other.proportion) *
        Math.exp(-squaredLabDistance(lab, other.lab) / (2 * 26 ** 2)),
    })).sort((first, second) => second.affinity - first.affinity).slice(0, 2);
    const affinity = neighbors.reduce((sum, entry) => sum + entry.affinity, 0);
    for (let i = 0; i < particles.length; i += 3) {
      const polar = 2 * random() - 1;
      const azimuth = 2 * Math.PI * random();
      const equator = Math.sqrt(1 - polar * polar);
      const layer = random();
      const r = Math.cbrt(random()) * (layer < 0.15 ? 1.65 : 1.24);
      const u = r * equator * Math.cos(azimuth);
      const v = r * equator * Math.sin(azimuth);
      const w = r * polar;

      let dl = radius * (u + 0.35 * v * w);
      let da = radius * (v + 0.45 * (u * u - w * w));
      let db = radius * (w + 0.3 * u * v);
      if (model === "covariance") {
        dl = ll * (u + 0.32 * v * w);
        da = al * u + aa * (v + 0.46 * (u * u - w * w));
        db = bl * u + ba * v + bb * (w + 0.38 * u * v);
      }
      const bridge = random();
      const target = random();
      if (model === "interconnected" && bridge < 0.55 * affinity) {
        const neighbor = target * affinity < neighbors[0].affinity ? neighbors[0] : neighbors[1];
        const [tl, ta, tb] = offsets[neighbor.i];
        const t = 0.57 * random();
        const arc = 1.5 * t * (1 - t);
        dl = dl * 0.34 + (tl - l) * t + (tb - b) * arc;
        da = da * 0.34 + (ta - a) * t;
        db = db * 0.34 + (tb - b) * t - (tl - l) * arc;
      }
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
  return { groups, scale };
}
