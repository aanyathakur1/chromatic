import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzePixels, collectionProfile } from "../src/domain/analysis.ts";
import { labToRgb, rgbToLab } from "../src/domain/color.ts";
import { clusterPalette } from "../src/domain/palette.ts";

const close = (actual, expected, epsilon = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= epsilon, `Expected ${expected}, got ${actual}`);

const red = [255, 0, 0, 255];
const blue = [0, 0, 255, 255];
const black = [0, 0, 0, 255];
const white = [255, 255, 255, 255];
const fixture = (...groups) => new Uint8ClampedArray(groups.flatMap(([pixel, count]) =>
  Array.from({ length: count }, () => pixel).flat()));
const solid = (pixel, count = 1) => analyzePixels(fixture([pixel, count]));

test("D65 Lab reference values for sRGB primaries, endpoints, and low-light toe", () => {
  const references = [
    [[255, 0, 0], [53.2408, 80.0925, 67.2032]],
    [[0, 255, 0], [87.7347, -86.1827, 83.1793]],
    [[0, 0, 255], [32.2970, 79.1875, -107.8602]],
    [[0, 0, 0], [0, 0, 0]],
    [[255, 255, 255], [100, 0, 0]],
    [[10, 10, 10], [2.74175, 0, 0]],
  ];
  for (const [rgb, expected] of references) rgbToLab(rgb).forEach((value, i) => close(value, expected[i], 0.0002));
});

test("round trips encoded sRGB bytes across the gamma break and gamut edges", () => {
  for (const r of [0, 1, 10, 11, 16, 128, 200, 255]) {
    for (const g of [0, 10, 32, 128, 255]) {
      for (const b of [0, 11, 63, 159, 255]) assert.deepEqual(labToRgb(rgbToLab([r, g, b])), [r, g, b]);
    }
  }
});

test("a solid image has one swatch, zero contrast, and its color's metrics", () => {
  const { metrics, palette } = solid(red, 4096);
  assert.equal(palette.length, 1);
  assert.equal(palette[0].hex, "#FF0000");
  assert.equal(palette[0].proportion, 1);
  close(metrics.brightness, 0.532408, 0.000001);
  close(metrics.warmth, 67.2032, 0.0001);
  assert.equal(metrics.saturation, 1);
  assert.equal(metrics.contrast, 0);
});

test("known two-color proportions survive deterministic downsampled-pixel selection", () => {
  const pixels = fixture([red, 3072], [blue, 1024]);
  const { palette } = analyzePixels(pixels);
  assert.deepEqual(palette.map(({ hex, proportion }) => [hex, proportion]), [["#FF0000", 0.75], ["#0000FF", 0.25]]);
  assert.deepEqual(analyzePixels(pixels), analyzePixels(pixels.slice()));
});

test("transparent pixels are excluded and partial alpha supplies fractional weight", () => {
  const mixed = analyzePixels(fixture([red, 1], [[0, 0, 255, 85], 1], [[255, 255, 255, 0], 10]));
  assert.deepEqual(mixed.palette.map(({ hex, proportion }) => [hex, proportion]), [["#FF0000", 0.75], ["#0000FF", 0.25]]);
  for (const metric of ["brightness", "warmth"]) {
    close(mixed.metrics[metric], 0.75 * solid(red).metrics[metric] + 0.25 * solid(blue).metrics[metric]);
  }
  assert.throws(() => solid([255, 0, 0, 0]), /no visible pixels/);
});

test("seeded K-means repeats on a multi-color fixture and recovers an empty cluster", () => {
  // With seed 7332 one center becomes empty during Lloyd updates.
  const points = [
    [10, 3, 85], [4, 10, 25], [14, 3, 66], [4, 7, 64], [13, 12, 73], [13, 5, 53],
    [2, 2, 99], [4, 4, 98], [10, 4, 30], [14, 1, 82], [8, 12, 17], [9, 8, 31],
    [2, 11, 1], [12, 9, 32], [5, 5, 18], [13, 4, 94],
  ].map(([l, a, weight]) => ({ lab: [l, a, 0], weight }));
  const palette = clusterPalette(points, 7332);
  assert.deepEqual(palette, clusterPalette(points, 7332));
  assert.equal(palette.length, 5);
  assert.ok(palette.every(({ lab, proportion }) => lab.every(Number.isFinite) && proportion > 0));
  close(palette.reduce((sum, { proportion }) => sum + proportion, 0), 1);
  assert.deepEqual(clusterPalette([{ lab: [50, 0, 0], weight: 0 }]), []);
});

test("repeated colors produce only occupied swatches when fewer than five colors exist", () => {
  const gray = [128, 128, 128, 255];
  const { palette } = analyzePixels(fixture([black, 1], [gray, 2], [white, 4]));
  assert.deepEqual(palette.map(({ hex }) => hex), ["#FFFFFF", "#808080", "#000000"]);
  close(palette.reduce((sum, { proportion }) => sum + proportion, 0), 1);
});

test("brightness tracks lightness and contrast uses the weighted 10th and 90th percentiles", () => {
  const gray = [128, 128, 128, 255];
  assert.equal(solid(black).metrics.brightness, 0);
  assert.equal(solid(white).metrics.brightness, 1);
  close(solid(gray).metrics.brightness, 0.53585, 0.00001);
  const split = analyzePixels(fixture([black, 1], [white, 1])).metrics;
  assert.equal(split.brightness, 0.5);
  assert.equal(split.contrast, 1);
  assert.equal(split.saturation, 0);
  assert.equal(analyzePixels(fixture([black, 1], [gray, 98], [white, 1])).metrics.contrast, 0);
  assert.equal(analyzePixels(fixture([[0, 0, 0, 25], 1], [white, 1])).metrics.contrast, 0);
});

test("collection updates on additions, individual removals, and clearing with equal photo weights", () => {
  const first = solid(black, 8192);
  const second = solid(white);
  const third = solid(red);
  const initial = collectionProfile([first]);
  assert.equal(initial.count, 1);
  assert.equal(initial.deviation.brightness, 0);
  const added = collectionProfile([first, second]);
  assert.equal(added.count, 2);
  assert.equal(added.mean.brightness, 0.5);
  assert.equal(added.deviation.brightness, 0.5);
  assert.deepEqual(added.palette.map(({ proportion }) => proportion), [0.5, 0.5]);

  const expanded = collectionProfile([first, second, third]);
  expanded.palette.forEach(({ proportion }) => close(proportion, 1 / 3));
  const removed = collectionProfile([second, third]);
  assert.equal(removed.count, 2);
  assert.deepEqual(new Set(removed.palette.map(({ hex }) => hex)), new Set(["#FFFFFF", "#FF0000"]));
  close(removed.mean.brightness, (1 + third.metrics.brightness) / 2);
  assert.equal(collectionProfile([]), null);
});

test("collection keeps each photo's within-image palette proportions", () => {
  const redAndBlue = analyzePixels(fixture([red, 3], [blue, 1]));
  const { palette } = collectionProfile([redAndBlue, solid(white)]);
  assert.deepEqual(palette.map(({ hex, proportion }) => [hex, proportion]),
    [["#FFFFFF", 0.5], ["#FF0000", 0.375], ["#0000FF", 0.125]]);
});

test("the same alpha-weighted post-resize distribution gives exactly the same analysis in any pixel order", () => {
  const pixels = new Uint8ClampedArray(4096 * 4);
  for (let i = 0; i < 4096; i++) pixels.set([i % 256, i >> 8, i * 23 % 256, i % 255 + 1], i * 4);
  const permuted = new Uint8ClampedArray(pixels.length);
  // Multiplication by an odd number permutes the 4,096 pixel positions.
  for (let i = 0; i < 4096; i++) permuted.set(pixels.subarray(i * 4, i * 4 + 4), (i * 311 % 4096) * 4);
  const original = analyzePixels(pixels);
  assert.deepEqual(analyzePixels(permuted), original);
  permuted.fill(255);
  assert.notDeepEqual(analyzePixels(permuted), original);
});
