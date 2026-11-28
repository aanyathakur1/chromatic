import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { writeFile, mkdir } from "node:fs/promises";
const { build } = await import(process.env.ESBUILD_MODULE ?? "esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const bundle = await build({
  entryPoints: [new URL("./study.mts", import.meta.url).pathname],
  bundle: true, format: "esm", write: false, tsconfig: "tsconfig.json",
  plugins: [{
    name: "phase-5b1-ribbon",
    setup(builder) {
      builder.onResolve({ filter: /^phase-5b1-ribbon$/ }, ({ path }) => ({ path, namespace: "history" }));
      builder.onLoad({ filter: /.*/, namespace: "history" }, () => ({
        contents: execFileSync("git", ["show", "01b588f:src/domain/fingerprint.ts"], { encoding: "utf8" }),
        loader: "ts", resolveDir: resolve("src/domain"),
      }));
    },
  }],
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error(error));
  const base = process.env.GEOMETRY_URL ?? "http://localhost:4174";
  await page.route(base + "/study.html", (route) => route.fulfill({ contentType: "text/html", body: '<script type="module" src="/geometry-study.js"></script>' }));
  await page.route(base + "/geometry-study.js", (route) => route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text }));
  await page.goto(base + "/study.html");
  await page.waitForFunction(() => globalThis.studyOutput, undefined, { timeout: 60000 });
  const { studyOutput, studyMetrics } = await page.evaluate(() => ({ studyOutput: globalThis.studyOutput, studyMetrics: globalThis.studyMetrics }));
  const folder = "docs/phase-5b-geometry";
  await mkdir(folder, { recursive: true });
  for (const [filename, encoded] of Object.entries(studyOutput)) {
    await writeFile(folder + "/" + filename, Buffer.from(encoded.split(",")[1], "base64"));
  }
  await writeFile(folder + "/measurements.json", JSON.stringify(studyMetrics, null, 2) + "\n");
  console.log(await browser.version());
} finally {
  await browser.close();
}
