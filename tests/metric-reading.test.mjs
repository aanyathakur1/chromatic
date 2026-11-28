import assert from "node:assert/strict";
import { test } from "node:test";
import { metricReading } from "../src/domain/metric-reading.ts";

test("metric readings use measured averages and variation at the documented thresholds", () => {
  const mean = { brightness: 0.35, saturation: 0.56, contrast: 0.15, warmth: -15 };
  const deviation = { brightness: 0.08, saturation: 0.15, contrast: 0.1, warmth: 12 };
  const collection = { mean, deviation, count: 4 };
  assert.match(metricReading("brightness", collection), /midtones.*Fairly consistent/);
  assert.match(metricReading("saturation", collection), /vivid.*Varies widely/);
  assert.match(metricReading("contrast", collection), /soft.*Some variation/);
  assert.match(metricReading("warmth", collection), /slightly toward blue.*Varies widely/);
  assert.equal(metricReading("warmth", { ...collection, count: 1, mean: { ...mean, warmth: 5 } }),
    "Nearly neutral along blue–yellow.");
});
