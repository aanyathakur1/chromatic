import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, writeFile } from "node:fs/promises";

const baseline = process.env.BASELINE_STUDIO_URL ?? "http://127.0.0.1:4174";
const revised = process.env.STUDIO_URL ?? "http://127.0.0.1:4173";
const run = promisify(execFile);
const samples = { before: [], after: [] };
for (let trial = 0; trial < 6; trial++) {
  const builds = trial % 2 ? ["after", "before"] : ["before", "after"];
  for (const build of builds) {
    const { stdout } = await run(process.execPath, ["tests/studio-profile.mjs"], {
      env: { ...process.env, STUDIO_URL: build === "before" ? baseline : revised },
    });
    const rows = stdout.trim().split("\n").map((line) => JSON.parse(line));
    if (rows.length !== 2 || rows[0].size !== 6 || rows[1].size !== 24) {
      throw new Error("Expected both Studio profiling workloads");
    }
    samples[build].push(...rows.map((row) => ({ trial, warmup: trial === 0, ...row })));
  }
  console.log("Completed interaction pair", trial);
}
const folder = process.env.EVALUATION_DIR ?? "docs/evaluation/refinement";
await mkdir(folder, { recursive: true });
await writeFile(folder + "/interactions.json", JSON.stringify(samples, null, 2) + "\n");
