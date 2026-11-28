import { analyzePixels, collectionProfile, METRICS, type CollectionProfile, type PhotoAnalysis } from "../../src/domain/analysis.ts";
import { decodePreview } from "../../src/browser/photo-preview.ts";
import { drawFingerprint, fingerprintPng } from "../../src/browser/fingerprint-canvas.ts";
import samples from "../../src/domain/sample-collections.json";
import { generateFingerprint as generateRibbon } from "phase-5b1-ribbon";
import { FINGERPRINT_WIDTH as width, FINGERPRINT_HEIGHT as height, generateFingerprint, PARTICLE_COUNT } from "../../src/domain/fingerprint.ts";
import { compareProfile } from "../../src/domain/matching.ts";
import { buildGeometry, type GeometryModel } from "./experiments.mts";

const studies = ["clusters", "interconnected", "covariance"] as const;
type Model = "ribbon" | "sculpture" | GeometryModel;
const labels = { clusters: "Weighted clusters", interconnected: "Interconnected structure", covariance: "Covariance field", sculpture: "Local covariance sculpture", ribbon: "Phase 5B.1 ribbon" };
const synthetic = (colors: number[][]) => analyzePixels(new Uint8ClampedArray(colors.flatMap((color) => [...color, 255])));
const cases: [string, PhotoAnalysis[]][] = [];
for (const { name, references } of samples) {
  const photos = await Promise.all(references.map(async (path) => {
    const response = await fetch("/samples/" + path);
    if (!response.ok) throw new Error(path);
    const { pixels } = await decodePreview(new File([await response.blob()], path));
    return analyzePixels(pixels);
  }));
  cases.push([name, photos]);
}
cases.push(["Monochromatic", [synthetic([[146, 146, 146]])]],
  ["Diverse synthetic", [
    synthetic([[230, 32, 43], [245, 199, 19], [25, 46, 177]]),
    synthetic([[25, 46, 177], [20, 172, 105], [25, 46, 177]]),
    synthetic([[230, 32, 43], [23, 22, 28], [238, 234, 226]]),
  ]]);

function canvas(w: number, h: number) {
  const element = document.createElement("canvas");
  element.width = w;
  element.height = h;
  return element.getContext("2d")!;
}
const plate = canvas(width, height);
const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const output = new Map<string, string>();
const stats: Record<string, unknown> = {};
const profiles = new Map<string, CollectionProfile>();
const colors = new Map<string, HTMLCanvasElement>();
const masks = new Map<string, HTMLCanvasElement>();
const occupancy = new Map<string, Set<number>>();
const density = new Map<string, Map<number, number>>();
for (const [name, analyses] of cases) {
  const ribbon = generateRibbon(analyses)!;
  const { palette, mean, deviation } = ribbon.profile;
  profiles.set(name, ribbon.profile);
  const axes = [0, 1, 2].map((axis) => palette.reduce((sum, swatch) => sum + swatch.lab[axis] * swatch.proportion, 0));
  const spread = axes.map((center, axis) => Math.sqrt(palette.reduce((sum, { lab, proportion }) =>
    sum + proportion * (lab[axis] - center) ** 2, 0)));
  const models: Record<string, unknown> = {};
  stats[name] = { palette, mean, deviation, axes, spread, models };
  for (const model of ["ribbon", ...studies, "sculpture"] as const) {
    const generation: number[] = [];
    const draw: number[] = [];
    let result = ribbon;
    let scale: number | undefined;
    for (let run = 0; run < 13; run++) {
      const start = performance.now();
      if (model === "ribbon") result = generateRibbon(analyses)!;
      else if (model === "sculpture") result = generateFingerprint(analyses)!;
      else {
        const ordered = analyses.map((analysis) => ({
          analysis,
          signature: JSON.stringify([METRICS.map((metric) => analysis.metrics[metric]),
            analysis.palette.map(({ lab, proportion }) => [...lab, proportion])]),
        })).sort((a, b) => a.signature < b.signature ? -1 : Number(a.signature > b.signature))
          .map(({ analysis }) => analysis);
        const profile = collectionProfile(ordered)!;
        const geometry = buildGeometry(profile, ordered, model);
        scale = geometry.scale;
        result = { profile, background: ribbon.background, groups: geometry.groups };
      }
      const after = performance.now();
      drawFingerprint(plate, result, 0, 0, width);
      if (run >= 4) {
        generation.push(after - start);
        draw.push(performance.now() - after);
      }
    }
    const key = model + name;
    const colored = canvas(width, height);
    drawFingerprint(colored, result, 0, 0, width);
    colors.set(key, colored.canvas);
    const gray = canvas(width, height);
    drawFingerprint(gray, { ...result, background: "#171717",
      groups: result.groups.map((group) => ({ ...group, hex: "#eeeeee" })) }, 0, 0, width);
    masks.set(key, gray.canvas);
    // Uncolored center occupancy at 20 logical pixels per bin, five marks minimum.
    const bins = new Map<number, number>();
    const xs: number[] = [];
    const ys: number[] = [];
    for (const { particles } of result.groups) {
      for (let i = 0; i < particles.length; i += 3) {
        const x = particles[i];
        const y = particles[i + 1];
        xs.push(x);
        ys.push(y);
        const cell = Math.floor(x / 20) + (width / 20) * Math.floor(y / 20);
        bins.set(cell, (bins.get(cell) ?? 0) + 1);
      }
    }
    const occupied = new Set([...bins].filter(([, count]) => count >= 5).map(([cell]) => cell));
    occupancy.set(key, occupied);
    density.set(key, bins);
    const span = (axis: number[]) => {
      axis.sort((a, b) => a - b);
      return axis[Math.floor(axis.length * 0.95)] - axis[Math.floor(axis.length * 0.05)];
    };
    models[model] = { generation: median(generation), draw: median(draw), scale, width90: span(xs), height90: span(ys),
      occupied: occupied.size, counts: result.groups.map(({ particles }) => particles.length / 3) };
    if (model === "sculpture") {
      const poster = await fingerprintPng(result, "poster", name);
      const photo = await createImageBitmap(poster);
      const proof = canvas(900, 1050);
      proof.drawImage(photo, 0, 0, 900, 1050);
      photo.close();
      output.set("poster-" + name.toLowerCase().replaceAll(" ", "-") + ".png", proof.canvas.toDataURL());
    }
  }
}

function sheet(name: string, rows: readonly Model[], monochrome: boolean) {
  const cellWidth = 440;
  const cellHeight = 218;
  const left = 330;
  const top = 100;
  const ctx = canvas(left + (cellWidth + 16) * cases.length + 16, top + (cellHeight + 16) * rows.length + 16);
  ctx.fillStyle = "#EDEDE7";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = "#171717";
  ctx.font = "bold 33px sans-serif";
  ctx.fillText(monochrome ? "Visual Fingerprint / Geometry without palette color" : "Visual Fingerprint / Geometry and measured color", 24, 44);
  ctx.font = "20px monospace";
  cases.forEach(([label], col) => ctx.fillText(label, left + col * (cellWidth + 16), 82));
  rows.forEach((row, i) => {
    const y = top + (cellHeight + 16) * i;
    ctx.fillText(labels[row], 24, y + 32, left - 37);
    cases.forEach(([label], col) => {
      const art = (monochrome ? masks : colors).get(row + label)!;
      ctx.drawImage(art, left + col * (cellWidth + 16), y, cellWidth, cellWidth * height / width);
    });
  });
  output.set(name + ".png", ctx.canvas.toDataURL());
}
sheet("experiments-color", studies, false);
sheet("experiments-monochrome", studies, true);
sheet("final-color", ["ribbon", "sculpture"], false);
sheet("final-monochrome", ["ribbon", "sculpture"], true);
const pairwise = Object.fromEntries(["ribbon", ...studies, "sculpture"].map((model) => {
  const named = cases.slice(0, 3).map(([name]) => name);
  return [model, named.flatMap((name, i) => named.slice(i + 1).map((other) => {
    const a = occupancy.get(model + name)!;
    const b = occupancy.get(model + other)!;
    const overlap = [...a].filter((cell) => b.has(cell)).length;
    const first = density.get(model + name)!;
    const second = density.get(model + other)!;
    let js = 0;
    for (const cell of new Set([...first.keys(), ...second.keys()])) {
      const p = (first.get(cell) ?? 0) / PARTICLE_COUNT;
      const q = (second.get(cell) ?? 0) / PARTICLE_COUNT;
      const m = (p + q) / 2;
      js += ((p ? p * Math.log2(p / m) : 0) + (q ? q * Math.log2(q / m) : 0)) / 2;
    }
    return { pair: [name, other], iou: overlap / (a.size + b.size - overlap), js };
  }))];
}));
const names = cases.slice(0, 3).map(([name]) => name);
const paletteDistances = names.flatMap((name, index) => names.slice(index + 1).map((other) => {
  const { palette, mean } = profiles.get(name)!;
  const scores = compareProfile({ palette, metrics: mean }, profiles.get(other)!);
  return { pair: [name, other], nearestDeltaE76: 60 * (1 - scores.color / 100),
    slicedTransport: 30 * (1 - scores.distribution / 100) };
}));
Object.assign(globalThis, { studyOutput: Object.fromEntries(output),
  studyMetrics: { cases: stats, paletteDistances, pairwise } });
