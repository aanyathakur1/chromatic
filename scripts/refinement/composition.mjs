import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { COMPOSITION_MODES, MODE_SETTINGS, optimizeComposition, pairDistance } from "../../src/domain/composition.ts";
import { trialSeeds } from "../evaluation/fixtures.ts";

const fixtures = JSON.parse(gunzipSync(readFileSync("docs/evaluation/compose.json.gz")));
const quantile = (sorted, p) => sorted[Math.floor((sorted.length - 1) * p)];
const rows = [];
const followUp = process.env.DYNAMIC_FOLLOWUP === "1";
const seeds = trialSeeds.slice(0, Number(process.env.SEED_COUNT ?? trialSeeds.length));
for (const { family, size, source, analyses, results } of fixtures) {
  const matrix = analyses.map((a) => analyses.map((b) => pairDistance(a, b)));
  const pairs = matrix.flatMap((row, i) => row.slice(i + 1)).sort((a, b) => a - b);
  for (const mode of COMPOSITION_MODES) {
    for (const lockedSlots of followUp ? [] : [[], [0, size - 1]]) {
      const strategies = [
        ["annealing", 5000], ["greedy", 5000], ["best-of-both", 5000],
        ["greedy-start", 5000], ["greedy-start", 2000],
      ];
      for (const [trial, seed] of seeds.entries()) {
        // Rotate run order to reduce bias from JIT warming and timing drift.
        for (let i = 0; i < strategies.length; i++) {
          const [strategy, budget] = strategies[(trial + i) % strategies.length];
          if (strategy === "greedy" && trial !== 0) continue;
          const result = optimizeComposition({ analyses, lockedSlots, mode, seed }, { strategy, budget, dynamicTarget: 0.75 });
          assert.ok(result.after.score >= result.before.score);
          assert.equal(new Set(result.order).size, size);
          for (const slot of lockedSlots) assert.equal(result.order[slot], slot);
          const optimum = !lockedSlots.length && size === 6
            ? results.find((row) => row.mode === { cohesive: "Cohesive", balanced: "Balanced", highContrast: "Dynamic" }[mode]).optimum
            : null;
          rows.push({ family, size, source, mode, lockedSlots, strategy, budget, seed, optimum, ...result });
        }
      }
    }
    const targets = followUp ? [
      ["fixed", .75], ["capped-p90", Math.min(.75, quantile(pairs, .90))],
      ["capped-p95", Math.min(.75, quantile(pairs, .95))],
    ] : [
      ["fixed", .75], ["p70", quantile(pairs, .70)], ["p80", quantile(pairs, .80)],
      ["p90", quantile(pairs, .90)], ["capped-p80", Math.min(.75, quantile(pairs, .80))],
    ];
    const methods = mode === "highContrast" ? targets : [["fixed", MODE_SETTINGS[mode].target]];
    for (const [targetName, target] of methods) {
      for (const seed of seeds) {
        const result = optimizeComposition({ analyses, lockedSlots: [], mode, seed }, { dynamicTarget: target, strategy: followUp ? "best-of-both" : "annealing" });
        const edges = result.order.flatMap((a, i, order) => [
          ...(i % 3 < 2 && i + 1 < size ? [matrix[a][order[i + 1]]] : []),
          ...(i + 3 < size ? [matrix[a][order[i + 3]]] : []),
        ]);
        rows.push({ family, size, source, mode, targetName, target, seed, order: result.order,
          neighbors: edges.reduce((sum, d) => sum + d, 0) / edges.length,
          edgeError: Math.sqrt(edges.reduce((sum, d) => sum + (d - target) ** 2, 0) / edges.length),
          ...result.after.components });
      }
    }
  }
}
writeFileSync(process.env.COMPOSITION_RESULTS ?? "docs/evaluation/refinement/composition.json.gz", gzipSync(JSON.stringify(rows)));
