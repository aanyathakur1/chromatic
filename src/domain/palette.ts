import { labToRgb, rgbToHex, squaredLabDistance, type Lab, type Rgb } from "./color.ts";

export type WeightedColor = { lab: Lab; weight: number };
export type Swatch = { lab: Lab; rgb: Rgb; hex: string; proportion: number };

const MAX_COLORS = 5;
const MAX_ITERATIONS = 12;

export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function nearest(lab: Lab, centers: Lab[]) {
  let index = 0;
  let distance = squaredLabDistance(lab, centers[0]);
  for (let i = 1; i < centers.length; i++) {
    const candidate = squaredLabDistance(lab, centers[i]);
    if (candidate < distance) {
      index = i;
      distance = candidate;
    }
  }
  return { index, distance };
}

function weightedChoice(scores: number[], random: () => number) {
  let target = scores.reduce((sum, score) => sum + score, 0) * random();
  for (const [i, score] of scores.entries()) {
    target -= score;
    if (target < 0) return i;
  }
  return -1;
}

function assign(points: WeightedColor[], centers: Lab[]) {
  const clusters = centers.map(() => ({ weight: 0, sum: [0, 0, 0] as Lab }));
  const assignments: number[] = [];
  for (const { lab, weight } of points) {
    const { index } = nearest(lab, centers);
    assignments.push(index);
    const cluster = clusters[index];
    cluster.weight += weight;
    cluster.sum[0] += lab[0] * weight;
    cluster.sum[1] += lab[1] * weight;
    cluster.sum[2] += lab[2] * weight;
  }
  return { clusters, assignments };
}

function centroid({ sum, weight }: { sum: Lab; weight: number }): Lab {
  return [sum[0] / weight, sum[1] / weight, sum[2] / weight];
}

// Positive finite weights are expected. Coverage is a fraction of total input weight.
export function clusterPalette(input: WeightedColor[], seed = 42): Swatch[] {
  const points = input.filter(({ weight }) => weight > 0);
  if (!points.length) return [];

  const random = seededRandom(seed);
  let centers = [points[weightedChoice(points.map(({ weight }) => weight), random)].lab];
  while (centers.length < MAX_COLORS) {
    const scores = points.map(({ lab, weight }) => nearest(lab, centers).distance * weight);
    const index = weightedChoice(scores, random);
    if (index < 0) break;
    centers.push(points[index].lab);
  }

  let previous: number[] = [];
  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    const { clusters, assignments } = assign(points, centers);
    const occupied = clusters.filter(({ weight }) => weight > 0);
    const next = occupied.map(centroid);
    if (occupied.length === centers.length && assignments.every((index, i) => index === previous[i])) break;

    // An empty cluster takes the largest weighted residual from the updated centers.
    while (next.length < centers.length) {
      let residual = 0;
      let replacement: Lab | undefined;
      for (const { lab, weight } of points) {
        const score = nearest(lab, next).distance * weight;
        if (score > residual) {
          residual = score;
          replacement = lab;
        }
      }
      if (!replacement) break;
      next.push(replacement);
    }
    previous = occupied.length === centers.length ? assignments : [];
    centers = next;
  }

  // A final assignment measures coverage even when the iteration budget is reached.
  const { clusters } = assign(points, centers);
  const total = clusters.reduce((sum, { weight }) => sum + weight, 0);
  return clusters.filter(({ weight }) => weight > 0).map((cluster) => {
    const lab = centroid(cluster);
    const rgb = labToRgb(lab);
    return { lab, rgb, hex: rgbToHex(rgb), proportion: cluster.weight / total };
  }).sort((a, b) => b.proportion - a.proportion);
}
