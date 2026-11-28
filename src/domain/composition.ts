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
  cohesive: { label: "Cohesive", description: "Smooth color and tonal transitions.", target: 0, weights: [0.8, 0.15, 0.05] },
  balanced: { label: "Balanced", description: "Spread color, tone, and visual intensity across the sheet.", target: 0.4, weights: [0.25, 0.6, 0.15] },
  highContrast: { label: "High contrast", description: "Create stronger neighboring differences while keeping the sheet balanced.", target: 0.75, weights: [0.65, 0.25, 0.1] },
} as const;

export const DEFAULT_SEED = 42;
export const ANNEALING_ITERATIONS = 5000;
const START_TEMPERATURE = 0.02;
const END_TEMPERATURE = 0.0002;
const SIMILARITY_THRESHOLD = 0.25;
const mean = (sum: number, count: number) => count ? sum / count : 0;

function pairDistance(a: PhotoAnalysis, b: PhotoAnalysis) {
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
export function createCompositionObjective(analyses: readonly PhotoAnalysis[]) {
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

  return function evaluate(order: readonly number[], mode: CompositionMode): ObjectiveScores {
    const { target, weights } = MODE_SETTINGS[mode];
    let transitions = 0;
    let clustering = 0;
    for (const [a, b] of edges) transitions += (distances[order[a]][order[b]] - target) ** 2;
    for (const [a, b] of nearby) clustering += Math.max(0, 1 - distances[order[a]][order[b]] / SIMILARITY_THRESHOLD) ** 2;
    const losses = [
      mean(transitions, edges.length) / Math.max(target, 1 - target) ** 2,
      (groupLoss(rows, order) + groupLoss(activeColumns, order)) / 2,
      mean(clustering, nearby.length),
    ];
    const [transitionScore, balanceScore, clusteringScore] = losses.map((loss) => 100 * (1 - loss));
    return {
      score: 100 * (1 - losses.reduce((sum, loss, i) => sum + weights[i] * loss, 0)),
      components: { transitions: transitionScore, balance: balanceScore, clustering: clusteringScore },
    };
  };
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

export function optimizeComposition({ analyses, lockedSlots, mode, seed }: OptimizationRequest): OptimizationResult {
  const started = performance.now();
  const evaluate = createCompositionObjective(analyses);
  const order = analyses.map((_, index) => index);
  const locked = new Set(lockedSlots);
  const movable = order.filter((index) => !locked.has(index));
  const before = evaluate(order, mode);
  let best = before;
  let bestOrder = order.slice();
  let current = before.score;
  let iterations = 0;
  const random = seededRandom(seed);

  if (movable.length >= 2 && before.score < 100) {
    for (; iterations < ANNEALING_ITERATIONS; iterations++) {
      const a = Math.floor(random() * movable.length);
      const pick = Math.floor(random() * (movable.length - 1));
      const i = movable[a];
      const j = movable[pick >= a ? pick + 1 : pick];
      [order[i], order[j]] = [order[j], order[i]];
      const next = evaluate(order, mode);
      const delta = (next.score - current) / 100;
      const temperature = START_TEMPERATURE * (END_TEMPERATURE / START_TEMPERATURE) **
        (iterations / (ANNEALING_ITERATIONS - 1));
      if (delta >= 0 || random() < Math.exp(delta / temperature)) {
        current = next.score;
        if (next.score > best.score) {
          best = next;
          bestOrder = order.slice();
        }
      } else {
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
  }
  return { order: bestOrder, before, after: best, improvement: best.score - before.score,
    iterations, runtimeMs: performance.now() - started };
}
