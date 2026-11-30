import { decodePreview } from "../../src/browser/photo-preview.ts";
import { drawFingerprint } from "../../src/browser/fingerprint-canvas.ts";
import { analyzePixels, collectionProfile } from "../../src/domain/analysis.ts";
import { optimizeComposition } from "../../src/domain/composition.ts";
import { generateFingerprint } from "../../src/domain/fingerprint.ts";
import { compareProfile, rankCandidates, DEFAULT_WEIGHTS } from "../../src/domain/matching.ts";
import { centroid, composition, delta } from "./compose.ts";
import { fingerprintChecks, geometry } from "./fingerprint.ts";
import { families, sizes, synthetic, transform, trialSeeds } from "./fixtures.ts";
import { match, type Sample } from "./match.ts";

function farthest(samples: Sample[]) {
  const centers = samples.map(({ analysis }) => centroid(analysis));
  const selected = [0];
  const remaining = centers.map((_, i) => i).slice(1);
  while (remaining.length) {
    const distance = (i: number) => Math.min(...selected.map((j) => delta(centers[i], centers[j])));
    remaining.sort((a, b) => distance(b) - distance(a) || a - b);
    selected.push(remaining.shift()!);
  }
  return selected.map((index) => samples[index]);
}

function tiled<T>(samples: T[], size: number) {
  return Array.from({ length: size }, (_, i) => samples[i % samples.length]);
}

function timings(size: number) {
  const pixels = Array.from({ length: size }, (_, i) => synthetic("diverse", i));
  const profiles = pixels.map(analyzePixels);
  const candidates = Array.from({ length: size }, (_, i) => analyzePixels(synthetic("mixed", i)));
  const reference = collectionProfile(profiles)!;
  const model = generateFingerprint(profiles)!;
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 520;
  const ctx = canvas.getContext("2d")!;
  function time(run: () => unknown) {
    const start = performance.now();
    run();
    return performance.now() - start;
  }
  return Array.from({ length: 35 }, (_, i) => ({
    trial: i - 5, size,
    imageAnalysis: time(() => pixels.map(analyzePixels)),
    candidateMatching: time(() => rankCandidates(candidates.map((item) => ({ components: compareProfile(item, reference) })), DEFAULT_WEIGHTS)),
    optimization: time(() => optimizeComposition({ analyses: profiles, lockedSlots: [], mode: "balanced", seed: trialSeeds[i % 30] })),
    fingerprint: time(() => generateFingerprint(profiles)),
    canvas: time(() => drawFingerprint(ctx, model, 0, 0, 1200)),
  })).slice(5);
}

export async function study(paths: string[]) {
  const samples: Sample[] = [];
  for (const id of paths) {
    const response = await fetch("/samples/" + id);
    if (!response.ok) throw new Error("Missing sample " + id);
    const { pixels } = await decodePreview(new File([await response.blob()], id, { type: "image/jpeg" }));
    samples.push({ id, pixels, analysis: analyzePixels(pixels) });
  }
  const blue = samples.filter(({ id }) => id.startsWith("blue-hour/"));
  const diverse = farthest(samples);
  const accents = diverse.filter((sample) => !blue.includes(sample));
  const mixed = blue.flatMap((sample, i) => [sample, accents[2 * i], accents[2 * i + 1]]);
  const mono = samples.map(({ id, pixels }) => ({ id: id + " [grayscale]", analysis: analyzePixels(transform(pixels, "grayscale")) }));
  const photoPools = { homogeneous: blue, diverse, monochromatic: mono, mixed };

  const compose = [];
  const performance = sizes.flatMap(timings);
  for (const family of families) {
    for (const size of sizes) {
      const pool = photoPools[family];
      const photos = family === "diverse" ? samples.filter((sample) => pool.slice(0, size).includes(sample)) : tiled(pool, size);
      const controls = Array.from({ length: size }, (_, i) => ({
        id: family + "-" + i, analysis: analyzePixels(synthetic(family, i)),
      }));
      for (const [source, collection] of [["synthetic", controls], ["licensed", photos]] as const) {
        const analyses = collection.map(({ analysis }) => analysis);
        compose.push({ family, size, source, ids: collection.map(({ id }) => id), analyses,
          results: composition(analyses) });
      }
    }
  }
  const fingerprints = [];
  for (const family of families) {
    const original = Array.from({ length: 6 }, (_, i) => synthetic(family, i));
    const analyses = original.map(analyzePixels);
    const checks = await fingerprintChecks(analyses);
    if (checks.some(({ identical }) => !identical)) throw new Error("Fingerprint invariance failed");
    const repeat = (await geometry(generateFingerprint(analyses)!)).signature;
    if (checks.some(({ signature }) => signature !== repeat)) throw new Error("Fingerprint repeat failed");
    for (const shift of [0, 4, 16, 40]) {
      const shifted = original.map((pixels, index) => analyzePixels(index === 0 ? transform(pixels, "temperature", shift) : pixels));
      fingerprints.push({ family, shift, ...(await geometry(generateFingerprint(shifted)!)), checks: shift === 0 ? checks : undefined });
    }
  }
  for (const group of ["afterglow", "blue-hour", "chroma"]) {
    const analyses = samples.filter(({ id }) => id.startsWith(group + "/")).slice(0, 6).map(({ analysis }) => analysis);
    fingerprints.push({ family: group, shift: 0, ...(await geometry(generateFingerprint(analyses)!)),
      checks: await fingerprintChecks(analyses) });
  }
  return { compose, performance, fingerprints, ...match(samples) };
}
