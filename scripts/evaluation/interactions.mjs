import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, writeFile } from "node:fs/promises";

const run = promisify(execFile);
const samples = [];
for (let trial = 0; trial < 6; trial++) {
  const { stdout } = await run(process.execPath, ["tests/studio-profile.mjs"]);
  const rows = stdout.trim().split("\n").map((line) => JSON.parse(line));
  if (rows.length !== 2 || rows[0].size !== 6 || rows[1].size !== 24) {
    throw new Error("Expected both Studio profiling workloads");
  }
  samples.push(...rows.map((row) => ({ trial, warmup: trial === 0, ...row })));
}
const folder = process.env.EVALUATION_DIR ?? "docs/evaluation";
await mkdir(folder, { recursive: true });
await writeFile(folder + "/interactions.json", JSON.stringify(samples, null, 2) + "\n");
