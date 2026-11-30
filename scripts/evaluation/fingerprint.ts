import { type PhotoAnalysis } from "../../src/domain/analysis.ts";
import { generateFingerprint } from "../../src/domain/fingerprint.ts";
import { shuffled } from "./compose.ts";
import { trialSeeds } from "./fixtures.ts";

type Model = NonNullable<ReturnType<typeof generateFingerprint>>;
async function signature(model: Model) {
  const bytes = new TextEncoder().encode(JSON.stringify({
    ...model, groups: model.groups.map(({ hex, particles }) => [hex, Array.from(particles)]),
  }));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function moments(points: number[][], weights: number[]) {
  const mass = weights.reduce((a, b) => a + b, 0);
  const mean = points[0].map((_, k) => points.reduce((sum, point, i) => sum + weights[i] * point[k], 0) / mass);
  const covariance = mean.map((a, k) => mean.map((b, j) =>
    points.reduce((sum, point, i) => sum + weights[i] * (point[k] - a) * (point[j] - b), 0) / mass));
  return { mean, covariance };
}

export async function geometry(model: Model) {
  const points: number[][] = [];
  const occupancy = new Array<number>(60 * 26).fill(0);
  for (const { particles } of model.groups) {
    for (let i = 0; i < particles.length; i += 3) {
      const x = particles[i], y = particles[i + 1];
      points.push([x, y]);
      occupancy[Math.floor(x / 20) + 60 * Math.floor(y / 20)]++;
    }
  }
  const spans = [0, 1].map((k) => {
    const ordered = points.map((point) => point[k]).sort((a, b) => a - b);
    return ordered[Math.floor(.95 * ordered.length)] - ordered[Math.floor(.05 * ordered.length)];
  });
  const { palette } = model.profile;
  return {
    signature: await signature(model), spans, occupiedCells: occupancy.filter((count) => count >= 5).length,
    occupancy, projected: moments(points, points.map(() => 1)),
    palette: moments(palette.map(({ lab }) => [...lab]), palette.map(({ proportion }) => proportion)),
    swatches: palette,
  };
}

export async function fingerprintChecks(analyses: PhotoAnalysis[]) {
  const start = analyses.map((_, i) => i);
  const original = await signature(generateFingerprint(analyses)!);
  return Promise.all(trialSeeds.map(async (seed) => {
    const renamed = analyses.map((analysis, i) => ({ filename: `renamed-${seed}-${i}.jpg`, analysis }));
    const reordered = shuffled(start, seed).map((i) => renamed[i]);
    // As in Studio, only analyses cross the generator boundary.
    const reorderedHash = await signature(generateFingerprint(reordered.map(({ analysis }) => analysis))!);
    return { seed, identical: original === reorderedHash, signature: reorderedHash };
  }));
}
