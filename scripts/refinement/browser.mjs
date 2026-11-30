import { readFile, writeFile, mkdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { cpus } from "node:os";

const { build } = await import(process.env.ESBUILD_MODULE ?? "esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const base = process.env.STUDIO_URL ?? "http://127.0.0.1:4173";
const target = process.env.EVALUATION_DIR ?? "docs/evaluation/refinement";
const baseline = process.env.CHROMATIC_BASELINE_SOURCE ?? "/workspace/work/chromatic-baseline-src";
const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `
      import { analyzePixels } from ${JSON.stringify(baseline + "/src/domain/analysis.ts")};
      export { evaluateBrowser } from "./scripts/refinement/browser-study.ts";
      export { analyzePixels as baseline };
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, format: "esm", write: false, tsconfig: "tsconfig.json",
});
const collections = JSON.parse(await readFile("src/domain/sample-collections.json", "utf8"));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  const page = await browser.newPage();
  await page.route(base + "/refinement.html", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.route(base + "/refinement.js", (route) => route.fulfill({ contentType: "text/javascript", body: bundle.text }));
  await page.goto(base + "/refinement.html");
  const { sheets, ...data } = await page.evaluate(async (collections) => {
    const { evaluateBrowser, baseline } = await import("/refinement.js");
    return evaluateBrowser(collections, baseline);
  }, collections);
  await mkdir(target + "/contact-sheets", { recursive: true });
  for (const { name, png } of sheets) await writeFile(target + "/contact-sheets/" + name + ".png", Buffer.from(png, "base64"));
  for (const [name, record] of Object.entries({
    ...data, environment: { browser: await browser.version(), cpu: cpus()[0].model, node: process.version },
  })) {
    const large = name === "rankingStability" || name === "transformations";
    const json = JSON.stringify(record, null, large ? 0 : 2) + "\n";
    await writeFile(target + "/" + name + (large ? ".json.gz" : ".json"), large ? gzipSync(json) : json);
  }
} finally {
  await browser.close();
}
