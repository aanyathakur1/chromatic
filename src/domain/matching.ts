import { METRICS, type CollectionProfile, type Metrics, type PhotoAnalysis } from "./analysis.ts";
import { squaredLabDistance } from "./color.ts";
import type { Swatch } from "./palette.ts";

export const COMPONENTS = ["color", "distribution", ...METRICS] as const;
export type Component = typeof COMPONENTS[number];
export type ComponentValues = Record<Component, number>;

export const DEFAULT_WEIGHTS: Readonly<ComponentValues> = {
  color: 40, distribution: 20, brightness: 10, saturation: 10, contrast: 10, warmth: 10,
};

// Full-penalty distances in feature units. Two population SDs can widen these scales.
const METRIC_FLOORS: Metrics = { brightness: 0.35, saturation: 0.45, contrast: 0.35, warmth: 60 };
const COLOR_SCALE = 60; // ΔE76
const DISTRIBUTION_SCALE = 30; // Mean absolute projected Lab transport

export function normalizeWeights(weights: Readonly<ComponentValues>): ComponentValues {
  const entries = COMPONENTS.map((key) => [key, Number.isFinite(weights[key]) ? Math.max(0, weights[key]) : 0] as const);
  const max = Math.max(...entries.map(([, value]) => value));
  if (!max) return normalizeWeights(DEFAULT_WEIGHTS);
  const total = entries.reduce((sum, [, value]) => sum + value / max, 0);
  return Object.fromEntries(entries.map(([key, value]) => [key, (value / max) / total])) as ComponentValues;
}

function shares(palette: Swatch[]) {
  const total = palette.reduce((sum, swatch) => sum + swatch.proportion, 0);
  return palette.map(({ proportion }) => proportion / total);
}

function nearestDistance(a: Swatch[], weights: number[], b: Swatch[]) {
  return a.reduce((sum, { lab }, index) => sum + weights[index] *
    Math.min(...b.map((other) => Math.sqrt(squaredLabDistance(lab, other.lab)))), 0);
}

// Axes, face diagonals and body diagonals of a cube, with opposite directions omitted.
const DIRECTIONS = [
  [1, 0, 0], [0, 1, 0], [0, 0, 1],
  [1, 1, 0], [1, -1, 0], [1, 0, 1], [1, 0, -1], [0, 1, 1], [0, 1, -1],
  [1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1],
].map((axis) => axis.map((value) => value / Math.hypot(...axis)));

function projectedTransport(a: Swatch[], p: number[], b: Swatch[], q: number[], axis: number[]) {
  const events = (palette: Swatch[], masses: number[], sign: number) =>
    palette.map(({ lab }, i) => ({
      position: lab.reduce((sum, value, k) => sum + value * axis[k], 0),
      mass: sign * masses[i],
    }));
  const ordered = [...events(a, p, 1), ...events(b, q, -1)].sort((left, right) => left.position - right.position);
  let imbalance = 0;
  let distance = 0;
  let previous = ordered[0].position;
  for (const { position, mass } of ordered) {
    distance += Math.abs(imbalance) * (position - previous);
    imbalance += mass;
    previous = position;
  }
  return distance;
}

const score = (distance: number, scale: number) => 100 * (1 - Math.min(1, Math.max(0, distance / scale)));

export function compareProfile(candidate: PhotoAnalysis, reference: CollectionProfile): ComponentValues {
  const { palette: a, metrics } = candidate;
  const { palette: b, mean, deviation } = reference;
  const p = shares(a);
  const q = shares(b);
  const color = (nearestDistance(a, p, b) + nearestDistance(b, q, a)) / 2;
  const distribution = DIRECTIONS.reduce((sum, axis) => sum + projectedTransport(a, p, b, q, axis), 0) / DIRECTIONS.length;
  const values = { color: score(color, COLOR_SCALE), distribution: score(distribution, DISTRIBUTION_SCALE) } as ComponentValues;
  for (const key of METRICS) {
    values[key] = score(Math.abs(metrics[key] - mean[key]), Math.max(METRIC_FLOORS[key], 2 * deviation[key]));
  }
  return values;
}

export function rankCandidates<T extends { components: ComponentValues | null }>(candidates: T[], weights: Readonly<ComponentValues>) {
  const normalized = normalizeWeights(weights);
  return candidates.map((candidate) => {
    const { components } = candidate;
    const score = components && Math.min(100, COMPONENTS.reduce((sum, key) => sum + components[key] * normalized[key], 0));
    return { ...candidate, score };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
