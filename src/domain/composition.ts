import type { PhotoAnalysis } from "./analysis.ts";
import { COMPONENTS, DEFAULT_WEIGHTS, compareProfile } from "./matching.ts";
import { seededRandom } from "./palette.ts";

export const GRID_COLUMNS = 3;
export const COMPOSITION_MODES = ["cohesive", "balanced", "highContrast"] as const;
export type CompositionMode = typeof COMPOSITION_MODES[number];
export const OBJECTIVE_COMPONENTS = ["transitions", "balance", "clustering"] as const;
export type ObjectiveComponent = typeof OBJECTIVE_COMPONENTS[number];
export type ObjectiveScores = { score: number; components: Record<ObjectiveComponent, number> };

export const MODE_SETTINGS = {
  cohesive: { label: "Cohesive", description: "Favor a gentle flow between neighboring photographs.", target: 0, weights: [0.8, 0.15, 0.05] },
  balanced: { label: "Balanced", description: "Distribute color and tone across rows and columns.", target: 0.4, weights: [0.25, 0.6, 0.15] },
  highContrast: { label: "Dynamic", description: "Favor strong neighbor contrasts drawn from the collection.", target: 0.75, weights: [0.65, 0.25, 0.1] },
} as const;

export const DEFAULT_SEED = 42;
export const ANNEALING_ITERATIONS = 5000;
const DYNAMIC_TARGET_QUANTILE = 0.90;
const START_TEMPERATURE = 0.02;
const END_TEMPERATURE = 0.0002;
const SIMILARITY_THRESHOLD = 0.25;
const mean = (sum: number, count: number) => count ? sum / count : 0;

export function pairDistance(a: PhotoAnalysis, b: PhotoAnalysis) {
  const components = compareProfile(a, {
    palette: b.palette, mean: b.metrics, count: 1,
    deviation: { brightness: 0, saturation: 0, contrast: 0, warmth: 0 },
  });
  return COMPONENTS.reduce((sum, key) => sum + DEFAULT_WEIGHTS[key] * (100 - components[key]), 0) / 10000;
}

function features({ metrics, palette }: PhotoAnalysis) {
  const chroma = [1, 2].map((axis) => {
    const centroid = palette.reduce((sum, swatch) => sum + swatch.proportion * swatch.lab[axis], 0);
    return Math.max(0, Math.min(1, (centroid + 128) / 256));
  });
  return [metrics.brightness, metrics.saturation, metrics.contrast, ...chroma];
}

/** The objective accepts permutations of indices into the original analysis array. */
export function createCompositionObjective(analyses: readonly PhotoAnalysis[], dynamicTarget?: number) {
  const distances = analyses.map(() => new Float64Array(analyses.length));
  const edges: [number, number][] = [];
  const nearby: [number, number][] = [];
  const rows: number[][] = [];
  const columns = Array.from({ length: GRID_COLUMNS }, (): number[] => []);
  for (let i = 0; i < analyses.length; i++) {
    const row = Math.floor(i / GRID_COLUMNS);
    const column = i % GRID_COLUMNS;
    (rows[row] ??= []).push(i);
    columns[column].push(i);
    for (let j = i + 1; j < analyses.length; j++) {
      distances[i][j] = distances[j][i] = pairDistance(analyses[i], analyses[j]);
      const separation = Math.floor(j / GRID_COLUMNS) - row + Math.abs(j % GRID_COLUMNS - column);
      if (separation === 1) edges.push([i, j]);
      if (separation <= 2) nearby.push([i, j]);
    }
  }
  const activeColumns = columns.filter((column) => column.length);
  const vectors = analyses.map(features);
  const sheetMean = Array.from({ length: 5 }, (_, k) => mean(
    vectors.reduce((sum, vector) => sum + vector[k], 0), vectors.length,
  ));

  function groupLoss(groups: number[][], order: readonly number[]) {
    let loss = 0;
    for (const group of groups) {
      for (let k = 0; k < sheetMean.length; k++) {
        let sum = 0;
        for (const slot of group) sum += vectors[order[slot]][k];
        loss += group.length * (sum / group.length - sheetMean[k]) ** 2;
      }
    }
    // Weighted variance of means of [0, 1] values is bounded by 1/4.
    return Math.min(1, 4 * mean(loss, order.length * sheetMean.length));
  }

  // Pair penalties depend on the photos and mode, so swaps only look them up.
  const pairDistances = distances.flatMap((row, i) => Array.from(row.subarray(i + 1))).sort((a, b) => a - b);
  const dynamicCap = MODE_SETTINGS.highContrast.target;
  const relativeTarget = Math.min(dynamicCap, pairDistances[Math.floor((pairDistances.length - 1) * DYNAMIC_TARGET_QUANTILE)] ?? 0);
  const clusteringPenalties = distances.map((row) => row.map((distance) =>
    Math.max(0, 1 - distance / SIMILARITY_THRESHOLD) ** 2));
  const transitionsByMode = Object.fromEntries(COMPOSITION_MODES.map((mode) => {
    const target = mode === "highContrast" ? dynamicTarget ?? relativeTarget : MODE_SETTINGS[mode].target;
    return [mode, {
      penalties: distances.map((row) => row.map((distance) => (distance - target) ** 2)),
      denominator: Math.max(target, 1 - target) ** 2,
    }];
  })) as Record<CompositionMode, { penalties: Float64Array[]; denominator: number }>;

  function score(order: readonly number[], mode: CompositionMode, components?: ObjectiveScores["components"]) {
    const { weights } = MODE_SETTINGS[mode];
    const { penalties, denominator } = transitionsByMode[mode];
    let transitionSum = 0;
    let clusteringSum = 0;
    for (const edge of edges) transitionSum += penalties[order[edge[0]]][order[edge[1]]];
    for (const pair of nearby) clusteringSum += clusteringPenalties[order[pair[0]]][order[pair[1]]];
    const transition = mean(transitionSum, edges.length) / denominator;
    const balance = (groupLoss(rows, order) + groupLoss(activeColumns, order)) / 2;
    const clustering = mean(clusteringSum, nearby.length);
    if (components) {
      components.transitions = 100 * (1 - transition);
      components.balance = 100 * (1 - balance);
      components.clustering = 100 * (1 - clustering);
    }
    return 100 * (1 - (weights[0] * transition + weights[1] * balance + weights[2] * clustering));
  }

  function evaluate(order: readonly number[], mode: CompositionMode): ObjectiveScores {
    const components = { transitions: 0, balance: 0, clustering: 0 };
    return { score: score(order, mode, components), components };
  }
  return Object.assign(evaluate, { score });
}

export type OptimizationRequest = {
  analyses: PhotoAnalysis[];
  lockedSlots: number[];
  mode: CompositionMode;
  seed: number;
};
export type OptimizationResult = {
  order: number[];
  before: ObjectiveScores;
  after: ObjectiveScores;
  improvement: number;
  iterations: number;
  runtimeMs: number;
};

type SearchStrategy = "annealing" | "greedy" | "best-of-both" | "greedy-start";

export function optimizeComposition(
  { analyses, lockedSlots, mode, seed }: OptimizationRequest,
  { strategy = "best-of-both", dynamicTarget, budget = ANNEALING_ITERATIONS }:
    { strategy?: SearchStrategy; dynamicTarget?: number; budget?: number } = {},
): OptimizationResult {
  const started = performance.now();
  const evaluate = createCompositionObjective(analyses, dynamicTarget);
  const order = analyses.map((_, index) => index);
  const locked = new Set(lockedSlots);
  const movable = order.filter((index) => !locked.has(index));
  const before = evaluate(order, mode);
  let best = before.score;
  let bestOrder = order.slice();
  let current = before.score;
  let greedyIterations = 0;
  let iterations = 0;
  const random = seededRandom(seed);

  if (movable.length >= 2 && before.score < 100 && strategy !== "annealing") {
    // Each pass evaluates every feasible swap against the same incumbent.
    while (true) {
      let swap: [number, number] | undefined;
      for (const [index, i] of movable.entries()) {
        for (let next = index + 1; next < movable.length; next++) {
          const j = movable[next];
          [order[i], order[j]] = [order[j], order[i]];
          const score = evaluate.score(order, mode);
          greedyIterations++;
          if (score > best + 1e-10) {
            best = score;
            swap = [i, j];
          }
          [order[i], order[j]] = [order[j], order[i]];
        }
      }
      if (!swap) break;
      const [i, j] = swap;
      [order[i], order[j]] = [order[j], order[i]];
    }
    bestOrder = order.slice();
    if (strategy === "best-of-both") {
      order.forEach((_, i) => { order[i] = i; });
    } else {
      current = best;
    }
  }

  if (movable.length >= 2 && current < 100 && strategy !== "greedy") {
    for (; iterations < budget; iterations++) {
      const a = Math.floor(random() * movable.length);
      const pick = Math.floor(random() * (movable.length - 1));
      const i = movable[a];
      const j = movable[pick >= a ? pick + 1 : pick];
      [order[i], order[j]] = [order[j], order[i]];
      const next = evaluate.score(order, mode);
      const delta = (next - current) / 100;
      const temperature = START_TEMPERATURE * (END_TEMPERATURE / START_TEMPERATURE) **
        (iterations / Math.max(1, budget - 1));
      if (delta >= 0 || random() < Math.exp(delta / temperature)) {
        current = next;
        if (next > best) {
          best = next;
          bestOrder = order.slice();
        }
      } else {
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
  }
  return { order: bestOrder, before, after: evaluate(bestOrder, mode), improvement: best - before.score,
    iterations: iterations + greedyIterations, runtimeMs: performance.now() - started };
}
