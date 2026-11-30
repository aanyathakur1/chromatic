import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzePixels } from "../src/domain/analysis.ts";
import { COMPOSITION_MODES, createCompositionObjective, optimizeComposition } from "../src/domain/composition.ts";
import {
  EMPTY_COMPOSITION, changeLayout, reconcileLayout, resetLayout, swapSlots, undoLayout,
} from "../src/domain/composition-layout.ts";

const solid = (...rgb) => analyzePixels(Uint8ClampedArray.of(...rgb, 255));
const dark = solid(15, 18, 24);
const light = solid(255, 223, 67);
const alternating = [dark, light, dark, light, dark, light];
const identity = [0, 1, 2, 3, 4, 5];
const grouped = [0, 2, 4, 1, 3, 5];
const fixture = [...alternating, solid(80, 120, 175), solid(180, 40, 120)];
const stable = (result) => ({ ...result, runtimeMs: 0 });

test("fixed seeds repeat, lock positions and retain every photograph in an incomplete grid", () => {
  const request = { analyses: fixture, lockedSlots: [0, 4, 7], mode: "balanced", seed: 147 };
  const first = optimizeComposition(request);
  assert.deepEqual(stable(first), stable(optimizeComposition(request)));
  assert.ok(first.iterations > 5000);
  for (const slot of request.lockedSlots) assert.equal(first.order[slot], slot);
  assert.deepEqual([...first.order].sort((a, b) => a - b), fixture.map((_, i) => i));
  const evaluate = createCompositionObjective(fixture);
  assert.deepEqual(first.after, evaluate(first.order, request.mode));
  assert.ok(first.runtimeMs >= 0);
});

test("empty, one-photo, and zero or one movable cases return immediately", () => {
  for (const [analyses, lockedSlots] of [[[], []], [[dark], []], [[dark, light], [0, 1]], [[dark, light], [0]]]) {
    const result = optimizeComposition({ analyses, lockedSlots, mode: "balanced", seed: 42 });
    assert.equal(result.iterations, 0);
    assert.equal(result.improvement, 0);
    assert.deepEqual(result.order, analyses.map((_, i) => i));
  }
});

test("two movable slots find the better of the only two feasible arrangements", () => {
  const request = { analyses: alternating, lockedSlots: [0, 1, 4, 5], mode: "cohesive", seed: 42 };
  const evaluate = createCompositionObjective(request.analyses);
  const swapped = [0, 1, 3, 2, 4, 5];
  const result = optimizeComposition(request);
  assert.equal(result.after.score, Math.max(evaluate(identity, request.mode).score, evaluate(swapped, request.mode).score));
});

test("spatial terms and modes distinguish grouped rows from a checkerboard", () => {
  const evaluate = createCompositionObjective(alternating);
  for (const mode of COMPOSITION_MODES) {
    const scores = evaluate(grouped, mode);
    assert.ok(scores.score >= 0 && scores.score <= 100);
    assert.notEqual(scores.score, evaluate(identity, mode).score);
  }
  const cohesive = evaluate(grouped, "cohesive");
  const contrast = evaluate(identity, "highContrast");
  assert.ok(cohesive.score > evaluate(identity, "cohesive").score);
  assert.ok(contrast.score > evaluate(grouped, "highContrast").score);
  assert.ok(evaluate(identity, "balanced").components.balance > evaluate(grouped, "balanced").components.balance);
  assert.notEqual(contrast.components.transitions, evaluate(identity, "balanced").components.transitions);
});

test("hybrid search matches the exhaustive best score for a small synthetic collection", () => {
  const evaluate = createCompositionObjective(alternating);
  function permutations(values) {
    return values.length === 0 ? [[]] : values.flatMap((value) =>
      permutations(values.filter((other) => other !== value)).map((tail) => [value, ...tail]));
  }
  for (const mode of COMPOSITION_MODES) {
    const optimum = Math.max(...permutations(identity).map((order) => evaluate(order, mode).score));
    const result = optimizeComposition({ analyses: alternating, mode, lockedSlots: [], seed: 42 });
    assert.equal(result.after.score, optimum);
  }
});

test("Dynamic derives a bounded target from the collection without changing other modes", () => {
  const analyses = [dark, solid(20, 22, 31)];
  const order = [0, 1];
  const revised = createCompositionObjective(analyses);
  const fixed = createCompositionObjective(analyses, .75);
  assert.equal(revised(order, "highContrast").components.transitions, 100);
  assert.ok(revised(order, "highContrast").score > fixed(order, "highContrast").score);
  assert.deepEqual(revised(order, "balanced"), fixed(order, "balanced"));
  assert.deepEqual(revised(order, "cohesive"), fixed(order, "cohesive"));
});

test("returned score is never below the initial score across modes and seeds", () => {
  for (const mode of COMPOSITION_MODES) {
    for (const seed of [0, 1, 432]) {
      const result = optimizeComposition({ analyses: fixture, mode, lockedSlots: [3, 6], seed });
      assert.ok(result.after.score >= result.before.score);
      assert.equal(result.improvement, result.after.score - result.before.score);
    }
  }
  const flat = optimizeComposition({ analyses: Array(5).fill(dark), mode: "highContrast", lockedSlots: [], seed: 12 });
  assert.deepEqual(flat.order, [0, 1, 2, 3, 4]);
  assert.equal(flat.improvement, 0);
});

test("adds append and removals preserve still-valid locks and relative free order", () => {
  const layout = { order: ["d", "c", "b", "a", "e"], locks: [{ slot: 1, id: "c" }, { slot: 4, id: "e" }] };
  assert.deepEqual(reconcileLayout(layout, ["a", "b", "c", "d", "e", "f"]), {
    order: ["d", "c", "b", "a", "e", "f"], locks: layout.locks,
  });
  assert.deepEqual(reconcileLayout(layout, ["a", "b", "c", "e"]), {
    order: ["b", "c", "a", "e"], locks: [{ slot: 1, id: "c" }],
  });
  assert.deepEqual(reconcileLayout(layout, ["a", "b", "d", "e"]), {
    order: ["d", "b", "a", "e"], locks: [],
  });
  assert.deepEqual(reconcileLayout({ order: ["c", "c", "missing"], locks: [] }, ["a", "b", "c"]).order,
    ["c", "a", "b"]);
});

test("undo restores swaps, locks and resets in reverse order", () => {
  const ids = ["a", "b", "c"];
  const initial = { ...EMPTY_COMPOSITION, layout: { order: ids, locks: [] } };
  const moved = swapSlots(initial, 1, 2);
  const locked = changeLayout(moved, { ...moved.layout, locks: [{ slot: 1, id: "c" }] });
  assert.equal(swapSlots(locked, 0, 1), locked);
  const reset = resetLayout(locked, ids);
  assert.deepEqual(reset.layout, initial.layout);
  assert.deepEqual(undoLayout(reset), locked);
  assert.deepEqual(undoLayout(locked), moved);
  assert.deepEqual(undoLayout(moved), initial);
  assert.equal(undoLayout(initial), initial);
});
