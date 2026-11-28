import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzePixels } from "../src/domain/analysis.ts";
import { allocateParticles, generateFingerprint, PARTICLE_COUNT, FINGERPRINT_HEIGHT, FINGERPRINT_WIDTH } from "../src/domain/fingerprint.ts";

const analyze = (...rgb) => analyzePixels(new Uint8ClampedArray(rgb.flatMap((color) => [...color, 255])));
const gray = analyze([93, 93, 93]);
const red = analyze([245, 35, 8], [115, 3, 35], [245, 35, 8]);
const blue = analyze([5, 25, 245], [95, 185, 249], [9, 16, 65]);

test("fingerprint is deterministic and invariant to photograph ordering and filenames", () => {
  const photos = [{ ...red, name: "red.jpg" }, { ...gray, name: "gray.jpg" }, { ...blue, name: "blue.jpg" }];
  assert.deepEqual(generateFingerprint(photos), generateFingerprint(photos));
  assert.deepEqual(generateFingerprint(photos), generateFingerprint(photos.toReversed()
    .map((photo, i) => ({ ...photo, name: `renamed-${i}.png` }))));
});

test("largest-remainder allocation conserves the total and follows palette coverage", () => {
  assert.deepEqual(allocateParticles([1, 1, 1], 8), [3, 3, 2]);
  assert.deepEqual(allocateParticles([0, 0]), [0, 0]);
  const fingerprint = generateFingerprint([red, blue, gray]);
  assert.equal(fingerprint.groups.reduce((count, group) => count + group.particles.length / 3, 0), PARTICLE_COUNT);
  fingerprint.groups.forEach(({ particles }, i) =>
    assert.ok(Math.abs(particles.length / 3 - PARTICLE_COUNT * fingerprint.profile.palette[i].proportion) < 1));
});

test("chromatically diverse data alters the particle field geometry", () => {
  function extent(fingerprint, axis) {
    const coordinates = fingerprint.groups.flatMap(({ particles }) =>
      Array.from(particles).filter((_, i) => i % 3 === axis));
    return Math.max(...coordinates) - Math.min(...coordinates);
  }
  const muted = generateFingerprint([gray]);
  const diverse = generateFingerprint([blue, red, gray]);
  const aspect = (fingerprint) => extent(fingerprint, 0) / extent(fingerprint, 1);
  assert.ok(Math.abs(aspect(diverse) - aspect(muted)) > 0.4);
  assert.ok(extent(diverse, 1) > extent(muted, 1) + 70);
});

test("empty, monochromatic, and single-image profiles produce finite reproducible output", () => {
  assert.equal(generateFingerprint([]), null);
  for (const analysis of [gray, blue, analyze([255,255,255]), analyze([0,255,0])]) {
    const result = generateFingerprint([analysis]);
    assert.equal(result.profile.count, 1);
    for (const { particles } of result.groups) {
      for (let i = 0; i < particles.length; i += 3) {
        assert.ok(particles[i] > 0 && particles[i] < FINGERPRINT_WIDTH);
        assert.ok(particles[i + 1] > 0 && particles[i + 1] < FINGERPRINT_HEIGHT);
        assert.ok(particles[i + 2] > 0 && Number.isFinite(particles[i + 2]));
      }
    }
  }
  assert.equal(generateFingerprint([gray]).groups.length, 1);
});

test("pale and near-black monochromatic collections choose a contrasting neutral substrate", () => {
  for (const [value, background] of [[255, "#191919"], [0, "#f3f2ee"]]) {
    const result = generateFingerprint([analyze([value, value, value])]);
    assert.equal(result.background, background);
    assert.equal(result.groups[0].hex, result.profile.palette[0].hex);
  }
});
