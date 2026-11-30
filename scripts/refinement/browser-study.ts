import { decodePreview } from "../../src/browser/photo-preview.ts";
import { analyzePixels, collectionProfile } from "../../src/domain/analysis.ts";
import { rgbToLab, squaredLabDistance, type Lab } from "../../src/domain/color.ts";
import { COMPOSITION_MODES, optimizeComposition, pairDistance } from "../../src/domain/composition.ts";
import { compareProfile, rankCandidates, DEFAULT_WEIGHTS } from "../../src/domain/matching.ts";
import { clusterPalette, seededRandom, type WeightedColor } from "../../src/domain/palette.ts";
import { shuffled } from "../evaluation/compose.ts";
import { sizes, synthetic, transform } from "../evaluation/fixtures.ts";
import { match, type Sample } from "../evaluation/match.ts";

type Collection = { name: string; references: string[]; candidates: string[] };
type Analyze = typeof analyzePixels;

function score(a: ReturnType<Analyze>, b: ReturnType<Analyze>) {
  return rankCandidates([{ components: compareProfile(b, collectionProfile([a])!) }], DEFAULT_WEIGHTS)[0].score;
}

// Replays the legacy palette-stage inputs without changing the scalar metrics.
function probePalette(rgba: Uint8ClampedArray, sample: boolean, canonical: boolean) {
  const points: WeightedColor[] = [];
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3]) points.push({ lab: rgbToLab([rgba[i], rgba[i + 1], rgba[i + 2]]), weight: rgba[i + 3] });
  }
  const random = seededRandom(32);
  let input = points;
  if (sample && points.length > 2048) {
    input = Array.from({ length: 2048 }, (_, i) => {
      const start = Math.floor(i * points.length / 2048);
      const size = Math.floor((i + 1) * points.length / 2048) - start;
      const point = points[start + Math.floor(random() * size)];
      return { lab: point.lab, weight: point.weight * size };
    });
  }
  if (canonical) input.sort((a, b) =>
    a.lab[0] - b.lab[0] || a.lab[1] - b.lab[1] || a.lab[2] - b.lab[2] || a.weight - b.weight);
  let target = input.reduce((sum, point) => sum + point.weight, 0) * seededRandom(42)();
  const firstCenter = input.find(({ weight }) => (target -= weight) < 0)?.lab;
  const palette = clusterPalette(input);
  return { firstCenter, palette };
}

function fixedCenterPass(pixels: Uint8ClampedArray, centers: Lab[]) {
  const totals = centers.map(() => ({ alpha: 0, sum: [0, 0, 0] }));
  const assignments = new Int8Array(pixels.length / 4).fill(-1);
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3];
    if (!alpha) continue;
    const lab = rgbToLab([pixels[i], pixels[i + 1], pixels[i + 2]]);
    let nearest = 0;
    let nearestDistance = Infinity;
    centers.forEach((center, index) => {
      const distance = squaredLabDistance(center, lab);
      if (distance < nearestDistance) {
        nearest = index;
        nearestDistance = distance;
      }
    });
    const total = totals[nearest];
    assignments[i / 4] = nearest;
    total.alpha += alpha;
    lab.forEach((value, channel) => { total.sum[channel] += value * alpha; });
  }
  return {
    assignments,
    means: totals.map(({ alpha, sum }) => sum.map((value) => alpha === 0 ? 0 : value / alpha)),
  };
}

async function drawSheet(files: File[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 840;
  canvas.height = 424;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#EDEDE7";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  const width = 272;
  const height = 204;
  for (const [index, file] of files.entries()) {
    const image = await createImageBitmap(file);
    try {
      const scale = Math.max(width / image.width, height / image.height);
      const w = width / scale;
      const h = height / scale;
      ctx.drawImage(image, (image.width - w) / 2, (image.height - h) / 2, w, h,
        8 + (index % 3) * 276, 6 + Math.floor(index / 3) * 208, width, height);
    } finally {
      image.close();
    }
  }
  return canvas.toDataURL("image/png").split(",")[1];
}

function resized(pixels: Uint8ClampedArray, width: number, height: number, reverse: boolean) {
  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  source.getContext("2d")!.putImageData(new ImageData(
    new Uint8ClampedArray(reverse ? transform(pixels, "reverse") : pixels), width, height), 0, 0);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * .71));
  canvas.height = Math.max(1, Math.round(height * .71));
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
}

export async function evaluateBrowser(collections: Collection[], baseline: Analyze) {
  const samples = new Map<string, Sample & { file: File; width: number; height: number }>();
  for (const { references, candidates } of collections) {
    for (const id of [...references, ...candidates]) {
      const response = await fetch("/samples/" + id);
      if (!response.ok) throw new Error("Missing sample " + id);
      const file = new File([await response.blob()], id, { type: "image/jpeg" });
      const { pixels, width, height } = await decodePreview(file);
      samples.set(id, { id, file, pixels, width, height, analysis: analyzePixels(pixels) });
    }
  }
  const after = match([...samples.values()]);
  const before = match([...samples.values()].map((sample) => ({ ...sample, analysis: baseline(sample.pixels) })), baseline);
  const transformations = { before: before.transformations, after: after.transformations };
  function stability({ rankings }: typeof after) {
    const originals = new Map(rankings.filter(({ component }) => component === null)
      .map((row) => [row.scenario + "/" + row.preset, row.ranks]));
    return rankings.map(({ scenario, preset, component, shift, ranks }) => {
      const reference = originals.get(scenario + "/" + preset)!;
      const positions = new Map(reference.map(({ id }, i) => [id, i]));
      return { scenario, preset, component, shift, winner: ranks[0].id,
        changedWinner: ranks[0].id !== reference[0].id,
        maxMovement: Math.max(...ranks.map(({ id }, i) => Math.abs(i - positions.get(id)!))) };
    });
  }
  const rankingStability = { before: stability(before), after: stability(after) };
  const pixelStages = [...samples.values()].map(({ id, pixels, width, height, analysis }) => {
    const reverse = transform(pixels, "reverse");
    const original = baseline(pixels);
    const reversed = baseline(reverse);
    const withPalette = (palette: typeof original.palette) => ({ ...original, palette });
    const sampleWidth = Math.max(1, Math.round(width * Math.min(1, 128 / Math.max(width, height))));
    const sampleHeight = Math.max(1, Math.round(height * Math.min(1, 128 / Math.max(width, height))));
    const resizedPixels = resized(pixels, sampleWidth, sampleHeight, false);
    const resizedReversedPixels = resized(pixels, sampleWidth, sampleHeight, true);
    const downsampled = analyzePixels(resizedPixels);
    const downsampledReverse = analyzePixels(resizedReversedPixels);
    const centers = original.palette.map(({ lab }) => lab);
    const fixed = fixedCenterPass(pixels, centers);
    const fixedReversed = fixedCenterPass(reverse, centers);
    const fixedCenterAssignmentMismatch = fixed.assignments.reduce((count, assignment, i) =>
      count + Number(assignment !== fixedReversed.assignments[fixed.assignments.length - i - 1]), 0);
    const fixedCenterMaxUpdateDelta = Math.max(...fixed.means.flatMap((centroid, index) =>
      centroid.map((value, channel) => Math.abs(value - fixedReversed.means[index][channel]))));
    const full = probePalette(pixels, false, false);
    const reversedFull = probePalette(reverse, false, false);
    const rescoredReorderedSwatches = score(original, { ...original, palette: original.palette.slice().reverse() });
    return {
      id, baseline: score(original, reversed), rescoredReorderedSwatches,
      sameFirstCenter: JSON.stringify(full.firstCenter) === JSON.stringify(reversedFull.firstCenter), revised: score(analysis, analyzePixels(reverse)),
      exactReversal: JSON.stringify(analysis) === JSON.stringify(analyzePixels(reverse)),
      metricDelta: Object.fromEntries(Object.entries(original.metrics).map(([key, value]) =>
        [key, reversed.metrics[key as keyof typeof original.metrics] - value])),
      legacySampleCanonicalOrder: score(withPalette(probePalette(pixels, true, true).palette), withPalette(probePalette(reverse, true, true).palette)),
      fullRasterOrder: score(withPalette(full.palette), withPalette(reversedFull.palette)),
      fullCanonicalOrder: score(withPalette(probePalette(pixels, false, true).palette), withPalette(probePalette(reverse, false, true).palette)),
      fixedCenterAssignmentMismatch, fixedCenterMaxUpdateDelta,
      resizedRasterScore: score(downsampled, downsampledReverse),
      resizeCommutesExactly: transform(resizedPixels, "reverse").every((byte, index) => byte === resizedReversedPixels[index]),
    };
  });
  const sheets = [];
  const sheetKey = [];
  const modeDiagnostics = [];
  for (const { name, references } of collections) {
    const photos = references.map((id) => samples.get(id)!);
    const analyses = photos.map(({ analysis }) => analysis);
    const choices = [...COMPOSITION_MODES, "fixedDynamic"] as const;
    const order = shuffled(choices.map((_, i) => i), 154 + name.charCodeAt(0));
    for (const [i, index] of order.entries()) {
      const choice = choices[index];
      const result = optimizeComposition({
        analyses, lockedSlots: [], mode: choice === "fixedDynamic" ? "highContrast" : choice, seed: 42,
      }, { dynamicTarget: choice === "fixedDynamic" ? .75 : undefined });
      const label = name.toLowerCase().replaceAll(" ", "-") + "-" + String.fromCharCode(97 + i);
      sheets.push({ name: label, png: await drawSheet(result.order.map((slot) => photos[slot].file)) });
      sheetKey.push({ sheet: label, choice, order: result.order });
      const edges = result.order.flatMap((a, i, order) => [
        ...(i % 3 < 2 ? [pairDistance(analyses[a], analyses[order[i + 1]])] : []),
        ...(i < 3 ? [pairDistance(analyses[a], analyses[order[i + 3]])] : []),
      ]);
      modeDiagnostics.push({ collection: name, mode: choice,
        meanNeighborDistance: edges.reduce((sum, d) => sum + d, 0) / edges.length,
        balance: result.after.components.balance, clustering: result.after.components.clustering });

    }
  }
  const performance = (["synthetic", "licensed"] as const).flatMap((source) => sizes.flatMap((size) => {
    const workload = source === "synthetic"
      ? Array.from({ length: size }, (_, i) => synthetic("diverse", i))
      : Array.from(samples.values()).slice(0, size).map(({ pixels }) => pixels);
    const timing = (analyze: Analyze) => {
      const start = window.performance.now();
      workload.map(analyze);
      return window.performance.now() - start;
    };
    return Array.from({ length: 35 }, (_, i) => {
      const first = i % 2 === 0 ? baseline : analyzePixels;
      const second = i % 2 === 0 ? analyzePixels : baseline;
      const a = timing(first);
      const b = timing(second);
      return { source, size, trial: i - 5, baseline: first === baseline ? a : b, revised: first === baseline ? b : a };
    }).slice(5);
  }));
  return { sheets, sheetKey, modeDiagnostics, pixelStages, transformations, rankingStability, performance };
}
