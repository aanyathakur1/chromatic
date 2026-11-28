import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzePixels, collectionProfile } from "../src/domain/analysis.ts";
import {
  COMPONENTS, DEFAULT_WEIGHTS, compareProfile, normalizeWeights, rankCandidates,
} from "../src/domain/matching.ts";

const metrics = { brightness: 0.35, saturation: 0.45, contrast: 0.1, warmth: 0 };
const swatch = (lab, proportion) => ({ lab, proportion, hex: "#000000", rgb: [0, 0, 0] });
const blue = swatch([40, 20, -50], 0.75);
const yellow = swatch([75, -10, 65], 0.25);
const baseline = { palette: [blue, yellow], metrics };
const reference = collectionProfile([baseline]);
const solid = (rgb) => analyzePixels(new Uint8ClampedArray([...rgb, 255]));
const only = (component) => Object.fromEntries(COMPONENTS.map((key) => [key, Number(key === component)]));

test("identical profiles score 100 across all six components and overall", () => {
  const components = compareProfile(baseline, reference);
  for (const value of Object.values(components)) assert.ok(Math.abs(value - 100) < 1e-9);
  assert.ok(rankCandidates([{ components }], DEFAULT_WEIGHTS)[0].score > 99.999999);
});

test("strongly dissimilar synthetic photographs score low", () => {
  const profile = collectionProfile([solid([0, 0, 255])]);
  const components = compareProfile(solid([255, 255, 180]), profile);
  assert.ok(rankCandidates([{ components }], DEFAULT_WEIGHTS)[0].score < 30);
});

test("palette order has no effect on either distance beyond floating-point precision", () => {
  const candidate = { ...baseline, palette: [swatch([30, 15, -35], 0.6), yellow, blue] };
  const oppositeOrder = compareProfile({ ...candidate, palette: [...candidate.palette].reverse() },
    { ...reference, palette: [...reference.palette].reverse() });
  const original = compareProfile(candidate, reference);
  for (const key of COMPONENTS) assert.ok(Math.abs(original[key] - oppositeOrder[key]) < 1e-9);
});

test("unequal palette sizes match perfectly when coverage is split among coincident centroids", () => {
  const split = { ...baseline, palette: [{ ...blue, proportion: 0.25 }, { ...blue, proportion: 0.5 }, yellow] };
  const equivalent = compareProfile(split, reference);
  assert.ok(equivalent.distribution > 99.999999);
  assert.ok(equivalent.color > 99.999999);
  const single = compareProfile({ ...baseline, palette: [blue] }, reference);
  assert.ok(single.distribution < 100 && single.color < 100);
});

test("transport detects a swap in coverage with unchanged swatch positions", () => {
  const swapped = { ...baseline, palette: [{ ...blue, proportion: 0.25 }, { ...yellow, proportion: 0.75 }] };
  const components = compareProfile(swapped, reference);
  assert.ok(components.color > 99.999999);
  assert.ok(components.distribution < 50);
});

test("component scores use bounded linear normalization", () => {
  const candidate = { ...baseline, metrics: { brightness: 0.525, saturation: 1, contrast: 1, warmth: -30 } };
  const components = compareProfile(candidate, reference);
  assert.ok(Math.abs(components.brightness - 50) < 1e-9);
  assert.ok(Math.abs(components.warmth - 50) < 1e-9);
  assert.equal(components.contrast, 0);
  assert.equal(components.saturation, 0);
  for (const value of Object.values(components)) assert.ok(value >= 0 && value <= 100);
});

test("weights normalize relative values and use defaults for all-zero or invalid values", () => {
  assert.deepEqual(normalizeWeights(DEFAULT_WEIGHTS), {
    color: 0.4, distribution: 0.2, brightness: 0.1, saturation: 0.1, contrast: 0.1, warmth: 0.1,
  });
  assert.deepEqual(normalizeWeights({ ...only("color"), color: -2, warmth: Infinity }),
    normalizeWeights(DEFAULT_WEIGHTS));
  const normalized = normalizeWeights({ ...DEFAULT_WEIGHTS, color: 100 });
  assert.ok(Math.abs(Object.values(normalized).reduce((a, b) => a + b) - 1) < 1e-12);
  assert.deepEqual(normalizeWeights({ ...only("brightness"), brightness: 37 }), only("brightness"));
});

test("zero variance stays finite and broader collections tolerate more metric variation", () => {
  assert.equal(reference.deviation.brightness, 0);
  const photo = (brightness) => ({ ...baseline, metrics: { ...metrics, brightness } });
  const diverse = collectionProfile([photo(0), photo(0.7)]);
  const candidate = photo(0.55);
  assert.equal(diverse.mean.brightness, reference.mean.brightness);
  assert.ok(compareProfile(candidate, diverse).brightness > compareProfile(candidate, reference).brightness);
});

test("candidate ranking changes with weights and preserves import order for ties and pending matches", () => {
  const candidates = [
    { id: "color", components: { ...only("color"), color: 100 } },
    { id: "pending", components: null },
    { id: "brightness", components: { ...only("brightness"), brightness: 100 } },
    { id: "tie", components: { ...only("color"), color: 100 } },
  ];
  assert.deepEqual(rankCandidates(candidates, DEFAULT_WEIGHTS).map(({ id }) => id),
    ["color", "tie", "brightness", "pending"]);
  assert.deepEqual(rankCandidates(candidates, only("brightness")).map(({ id }) => id),
    ["brightness", "color", "tie", "pending"]);
});

test("replacing the reference changes ranking with the same cached candidate analyses", () => {
  const photos = [solid([10, 20, 100]), solid([230, 230, 120])];
  const rankAgainst = (referencePhoto) => rankCandidates(photos.map((photo, id) => ({
    id, components: compareProfile(photo, collectionProfile([referencePhoto])),
  })), DEFAULT_WEIGHTS).map(({ id }) => id);
  assert.deepEqual(rankAgainst(photos[0]), [0, 1]);
  assert.deepEqual(rankAgainst(photos[1]), [1, 0]);
});
