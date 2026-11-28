import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPONENTS, rankCandidates } from "../src/domain/matching.ts";
import { DEFAULT_COMPOSE_DISPLAY, MATCH_PRESETS, restoreComposeDisplay, restoreMatchPreset } from "../src/domain/studio-preferences.ts";

test("matching presets use the six expected weights and change ranking without changing components", () => {
  assert.deepEqual(Object.values(MATCH_PRESETS).map((weights) => COMPONENTS.map((key) => weights[key])), [
    [40, 20, 10, 10, 10, 10], [50, 30, 5, 5, 5, 5], [10, 10, 30, 10, 30, 10], [20, 10, 10, 45, 10, 5],
  ]);
  const candidates = [
    { id: "palette", components: { color: 100, distribution: 100, brightness: 0, saturation: 0, contrast: 0, warmth: 0 } },
    { id: "tone", components: { color: 0, distribution: 0, brightness: 100, saturation: 0, contrast: 100, warmth: 0 } },
  ];
  assert.equal(rankCandidates(candidates, MATCH_PRESETS["Color first"])[0].id, "palette");
  assert.equal(rankCandidates(candidates, MATCH_PRESETS["Light & mood"])[0].id, "tone");
});

test("legacy weights infer a preset when possible and an explicitly custom choice persists", () => {
  assert.equal(restoreMatchPreset(MATCH_PRESETS.Balanced), "Balanced");
  assert.equal(restoreMatchPreset({ ...MATCH_PRESETS.Balanced, color: 41 }), "Custom");
  assert.equal(restoreMatchPreset(MATCH_PRESETS.Balanced, "Custom"), "Custom");
});

test("old manifests default display preferences and valid preferences round-trip", () => {
  assert.deepEqual(restoreComposeDisplay(), DEFAULT_COMPOSE_DISPLAY);
  assert.deepEqual(restoreComposeDisplay({ aspect: "unknown", view: "unknown", fit: false }), DEFAULT_COMPOSE_DISPLAY);
  const display = { view: "Preview", aspect: "3:4", fit: true };
  assert.deepEqual(restoreComposeDisplay(JSON.parse(JSON.stringify(display))), display);
});
