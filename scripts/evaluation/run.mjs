import { readFile, writeFile, mkdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { cpus, platform, release } from "node:os";

const { build } = await import(process.env.ESBUILD_MODULE ?? "esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const base = (process.env.STUDIO_URL ?? "http://127.0.0.1:4173").replace(/\/$/, "");
const folder = process.env.EVALUATION_DIR ?? "docs/evaluation";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  const { outputFiles: [bundle] } = await build({
    stdin: { contents: 'export { study } from "./scripts/evaluation/study.ts"', resolveDir: process.cwd() },
    bundle: true, format: "esm", write: false, tsconfig: "tsconfig.json",
  });
  const collections = JSON.parse(await readFile("src/domain/sample-collections.json", "utf8"));
  const paths = collections.flatMap(({ references, candidates }) => [...references, ...candidates]);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route(base + "/evaluation.html", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.route(base + "/evaluation.js", (route) => route.fulfill({ contentType: "text/javascript", body: bundle.text }));
  await page.goto(base + "/evaluation.html");
  const results = await page.evaluate(async (paths) => {
    const { study } = await import("/evaluation.js");
    return study(paths);
  }, paths);
  await mkdir(folder, { recursive: true });
  for (const [name, data] of Object.entries(results)) {
    const json = JSON.stringify(data) + "\n";
    const compressed = name === "compose" || name === "rankings";
    await writeFile(folder + "/" + name + (compressed ? ".json.gz" : ".json"), compressed ? gzipSync(json) : json);
  }
  await writeFile(folder + "/environment.json", JSON.stringify({
    browser: await browser.version(), platform: platform(), release: release(),
    cpu: cpus()[0].model, logicalProcessors: cpus().length, node: process.version,
    viewport: [1440, 900], samplePaths: paths,
  }, null, 2) + "\n");
} finally {
  await browser.close();
}
