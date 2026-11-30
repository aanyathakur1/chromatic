import { type PhotoAnalysis } from "../../src/domain/analysis.ts";
import { COMPOSITION_MODES, createCompositionObjective, MODE_SETTINGS, optimizeComposition } from "../../src/domain/composition.ts";
import { compareProfile, DEFAULT_WEIGHTS, COMPONENTS } from "../../src/domain/matching.ts";
import { seededRandom } from "../../src/domain/palette.ts";
import { trialSeeds } from "./fixtures.ts";

type Evaluate = ReturnType<typeof createCompositionObjective>;
type Mode = typeof COMPOSITION_MODES[number];

export function shuffled(order: number[], seed: number) {
  const random = seededRandom(seed);
  const result = order.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function greedy(order: number[], evaluate: Evaluate, mode: Mode) {
  let best = evaluate(order, mode).score;
  while (true) {
    let swap: [number, number] | undefined;
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        [order[i], order[j]] = [order[j], order[i]];
        const score = evaluate(order, mode).score;
        if (score > best + 1e-10) {
          best = score;
          swap = [i, j];
        }
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
    if (!swap) return order;
    const [i, j] = swap;
    [order[i], order[j]] = [order[j], order[i]];
  }
}

function exhaustive(order: number[], evaluate: Evaluate, mode: Mode, index = 0): number {
  if (index === order.length) return evaluate(order, mode).score;
  let best = -Infinity;
  for (let j = index; j < order.length; j++) {
    [order[index], order[j]] = [order[j], order[index]];
    best = Math.max(best, exhaustive(order, evaluate, mode, index + 1));
    [order[index], order[j]] = [order[j], order[index]];
  }
  return best;
}

export function centroid({ palette }: PhotoAnalysis) {
  return [0, 1, 2].map((k) => palette.reduce((sum, { proportion, lab }) => sum + proportion * lab[k], 0));
}

export function delta(a: number[], b: number[]) {
  return Math.hypot(...a.map((value, k) => value - b[k]));
}

function pairDistance(a: PhotoAnalysis, b: PhotoAnalysis) {
  const values = compareProfile(a, { palette: b.palette, mean: b.metrics, count: 1,
    deviation: { brightness: 0, saturation: 0, contrast: 0, warmth: 0 } });
  return COMPONENTS.reduce((sum, key) => sum + DEFAULT_WEIGHTS[key] * (100 - values[key]), 0) / 10000;
}

function slotDistance(a: number, b: number) {
  return Math.abs(Math.floor(a / 3) - Math.floor(b / 3)) + Math.abs(a % 3 - b % 3);
}

export function composition(analyses: PhotoAnalysis[]) {
  const start = analyses.map((_, i) => i);
  const centers = analyses.map(centroid);
  const features = analyses.map(({ metrics }, i) => [
    metrics.brightness, metrics.saturation, metrics.contrast,
    ...centers[i].slice(1).map((value) => Math.max(0, Math.min(1, (value + 128) / 256))),
  ]);
  const mean = features[0].map((_, k) => features.reduce((sum, row) => sum + row[k], 0) / start.length);
  function balance(groups: number[][]) {
    const loss = groups.reduce((sum, group) => sum + mean.reduce((total, center, k) => {
      const groupMean = group.reduce((value, i) => value + features[i][k], 0) / group.length;
      return total + group.length * (groupMean - center) ** 2;
    }, 0), 0);
    return 100 * (1 - Math.min(1, 4 * loss / (start.length * mean.length)));
  }
  const pairs = analyses.flatMap((a, i) => analyses.slice(i + 1).map((b, j) => ({
    i, j: i + j + 1, distance: pairDistance(a, b), colorDelta: delta(centers[i], centers[i + j + 1]),
  })));
  const diagnostics = (order: number[]) => {
    const slots = order.map((_, i) => order.indexOf(i));
    const neighbors = pairs.filter(({ i, j }) => slotDistance(slots[i], slots[j]) === 1);
    const similar = pairs.filter(({ distance }) => distance < .25);
    return {
      neighborDeltaE: neighbors.reduce((sum, pair) => sum + pair.colorDelta, 0) / neighbors.length,
      neighborDistance: neighbors.reduce((sum, pair) => sum + pair.distance, 0) / neighbors.length,
      similarPairSeparation: similar.length ?
        similar.reduce((sum, { i, j }) => sum + slotDistance(slots[i], slots[j]), 0) / similar.length : null,
      similarPairCount: similar.length,
      rowBalance: balance(Array.from({ length: order.length / 3 }, (_, i) => order.slice(3 * i, 3 * i + 3))),
      columnBalance: balance([0, 1, 2].map((column) => order.filter((_, i) => i % 3 === column))),
    };
  };
  return COMPOSITION_MODES.flatMap((mode) => {
    const init = performance.now();
    const evaluate = createCompositionObjective(analyses);
    const setupMs = performance.now() - init;
    const before = evaluate(start, mode);
    const exactStart = performance.now();
    const optimum = start.length === 6 ? exhaustive(start.slice(), evaluate, mode) : null;
    const exactMs = optimum === null ? null : performance.now() - exactStart + setupMs;
    const result = (algorithm: string, order: number[], seed: number | null, runtimeMs: number, iterations?: number) => {
      const after = evaluate(order, mode);
      return { mode: MODE_SETTINGS[mode].label, algorithm, seed, order, before, after, runtimeMs, iterations,
        improvement: after.score - before.score, optimum, exactMs,
        gap: optimum === null ? null : Math.max(0, optimum - after.score), ...diagnostics(order) };
    };
    const greedyStart = performance.now();
    const greedyOrder = greedy(start.slice(), evaluate, mode);
    const greedyMs = performance.now() - greedyStart + setupMs;
    const originalStart = performance.now();
    evaluate(start, mode);
    const originalMs = performance.now() - originalStart + setupMs;
    return [
      result("original", start, null, originalMs),
      result("greedy", greedyOrder, null, greedyMs),
      ...trialSeeds.flatMap((seed) => {
        const randomStart = performance.now();
        const order = shuffled(start, seed);
        evaluate(order, mode);
        const randomMs = performance.now() - randomStart + setupMs;
        const annealed = optimizeComposition({ analyses, lockedSlots: [], mode, seed });
        if (annealed.after.score + 1e-10 < before.score ||
          (optimum !== null && annealed.after.score > optimum + 1e-10)) throw new Error("Invalid annealing score");
        return [
          result("random", order, seed, randomMs),
          result("annealing", annealed.order, seed, annealed.runtimeMs, annealed.iterations),
        ];
      }),
    ];
  });
}
