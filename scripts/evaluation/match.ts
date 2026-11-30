import { analyzePixels, collectionProfile, type PhotoAnalysis } from "../../src/domain/analysis.ts";
import { COMPONENTS, compareProfile, rankCandidates } from "../../src/domain/matching.ts";
import { MATCH_PRESETS, PRESET_NAMES } from "../../src/domain/studio-preferences.ts";
import { transform } from "./fixtures.ts";

export type Sample = { id: string; pixels: Uint8ClampedArray; analysis: PhotoAnalysis };
const effects: [string, string, number][] = [
  ["identical", "copy", 0], ["brighter 8", "brightness", 8], ["brighter 32", "brightness", 32],
  ["darker 8", "brightness", -8], ["darker 32", "brightness", -32],
  ["saturation 0.8", "saturation", .8], ["saturation 0.4", "saturation", .4],
  ["saturation 1.2", "saturation", 1.2], ["saturation 1.6", "saturation", 1.6],
  ["warmer 8", "temperature", 8], ["warmer 32", "temperature", 32],
  ["cooler 8", "temperature", -8], ["cooler 32", "temperature", -32],
  ["grayscale", "grayscale", 0], ["contrast 0.85", "contrast", .85], ["contrast 0.5", "contrast", .5],
  ["contrast 1.15", "contrast", 1.15], ["contrast 1.5", "contrast", 1.5],
  ["reverse raster", "reverse", 0],
];

export function match(samples: Sample[], analyze = analyzePixels) {
  const transformations = samples.flatMap(({ id, pixels, analysis }) => {
    const reference = collectionProfile([analysis])!;
    const controls = effects.map(([label, effect, value]) => ({
      candidate: label, analysis: analyze(transform(pixels, effect, value)),
    }));
    const unrelated = samples.filter((sample) => sample.id !== id).map((sample) => ({
      candidate: sample.id, components: compareProfile(sample.analysis, reference), analysis: sample.analysis,
    })).sort((a, b) => b.components.color - a.components.color).slice(0, 1);
    return rankCandidates([
      ...controls.map((item) => ({ ...item, components: compareProfile(item.analysis, reference) })),
      ...unrelated,
    ], MATCH_PRESETS.Balanced).map(({ candidate, score, components, analysis: result }) => ({
      reference: id, candidate, kind: candidate.includes("/") ? "palette neighbor" : candidate, score, components,
      metrics: result.metrics, referenceMetrics: analysis.metrics,
    }));
  });

  const scenarios = samples.map(({ id, analysis, pixels }) => ({
    id, references: [analysis], candidates: [
      ...samples.filter((sample) => sample.id !== id).map((sample) => ({ id: sample.id, analysis: sample.analysis })),
      ...effects.filter(([label]) => !["identical", "reverse raster"].includes(label))
        .map(([label, effect, value]) => ({ id: label, analysis: analyze(transform(pixels, effect, value)) })),
    ],
  }));
  const groups = [...new Set(samples.map(({ id }) => id.split("/")[0]))];
  for (const group of groups) {
    scenarios.push({
      id: group, references: samples.filter(({ id }) => id.startsWith(group + "/")).slice(0, 6).map(({ analysis }) => analysis),
      candidates: samples.filter(({ id }) => !id.startsWith(group + "/")),
    });
  }

  const rankings = scenarios.flatMap((scenario) => {
    const reference = collectionProfile(scenario.references)!;
    const candidates = scenario.candidates.map(({ id, analysis }) => ({ id, components: compareProfile(analysis, reference) }));
    return PRESET_NAMES.flatMap((preset) => {
      const weights = MATCH_PRESETS[preset];
      const rank = (w: typeof weights) => rankCandidates(candidates, w).map(({ id, score }) => ({ id, score }));
      return [
        { scenario: scenario.id, preset, component: null, shift: 0, ranks: rank(weights) },
        ...COMPONENTS.flatMap((component) => [-10, -5, -1, 1, 5, 10].map((shift) => {
          const adjusted = Math.max(0, weights[component] + shift);
          return { scenario: scenario.id, preset, component, shift, appliedShift: adjusted - weights[component],
            ranks: rank({ ...weights, [component]: adjusted }) };
        })),
      ];
    });
  });
  return { transformations, rankings };
}
