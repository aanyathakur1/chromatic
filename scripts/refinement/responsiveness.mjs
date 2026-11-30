import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

const { build } = await import(process.env.ESBUILD_MODULE ?? "esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const base = process.env.STUDIO_URL ?? "http://127.0.0.1:4173";
const baseline = process.env.CHROMATIC_BASELINE_SOURCE ?? "/workspace/work/chromatic-baseline-src";
const folder = process.env.EVALUATION_DIR ?? "docs/evaluation/refinement";
const fixtures = JSON.parse(gunzipSync(await readFile("docs/evaluation/compose.json.gz")));
const options = [
  { strategy: "legacy", budget: 5000 }, { strategy: "annealing", budget: 5000 }, { strategy: "greedy" },
  { strategy: "best-of-both", budget: 5000 }, { strategy: "greedy-start", budget: 5000 },
  { strategy: "greedy-start", budget: 2000 },
];
const sequence = Array.from({ length: 7 }, (_, trial) => options.map((_, i) => ({
  trial, ...options[(i + trial) % options.length], dynamicTarget: .75,
}))).flat();
const { outputFiles: [code] } = await build({
  stdin: {
    contents: `
      import { optimizeComposition } from "./src/domain/composition.ts";
      import { optimizeComposition as legacy } from ${JSON.stringify(baseline + "/src/domain/composition.ts")};
      const options = ${JSON.stringify(sequence)};
      let trial = 0;
      self.onmessage = ({ data }) => {
        const option = options[trial++];
        const result = option.strategy === "legacy" ? legacy(data) : optimizeComposition(data, option);
        self.postMessage({ result });
      };
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, format: "iife",
});

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
const output = [];
try {
  for (const size of [6, 24]) {
    const { ids, analyses } = fixtures.find((row) => row.source === "licensed" && row.family === "diverse" && row.size === size);
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.route(base + "/strategy-setup.html", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.route(base + "/strategy-worker.js", (route) =>
      route.fulfill({ contentType: "text/javascript", body: code.text }));
    await page.addInitScript(() => {
      window.Worker = class extends Worker {
        constructor(_url, options) { super("/strategy-worker.js", options); }
        postMessage(...args) {
          this.addEventListener("message", ({ data }) => {
            window.searchTiming.workerResult = performance.now();
            window.searchTiming.kernel = data.result.runtimeMs;
            window.searchTiming.score = data.result.after.score;
          }, { once: true, capture: true });
          super.postMessage(...args);
        }
      };
    });
    await page.goto(base + "/strategy-setup.html");
    await page.evaluate(async ({ ids, analyses }) => {
      const records = await Promise.all(ids.map(async (path, i) => {
        const id = String(i);
        const response = await fetch("/samples/" + path);
        if (!response.ok) throw new Error("Missing " + path);
        const blob = await response.blob();
        return { id, file: new File([blob], path, { type: "image/jpeg" }), preview: blob,
          pixels: new Uint8ClampedArray(), width: 1, height: 1, analysisVersion: 2,
          result: { id, analysis: analyses[i] } };
      }));
      await new Promise((resolve, reject) => {
        const open = indexedDB.open("chromatic-studio", 2);
        open.onerror = () => reject(open.error);
        open.onupgradeneeded = () => {
          const db = open.result;
          const photos = db.createObjectStore("photos", { keyPath: "id" });
          for (const record of records) photos.put(record);
          db.createObjectStore("workspace").put({
            revision: 1, references: records.map(({ id }) => id), candidates: [],
          }, "current");
        };
        open.onsuccess = () => { open.result.close(); resolve(); };
      });
    }, { ids, analyses });
    await page.goto(base + "/studio/#compose");
    await page.getByRole("button", { name: "Optimize arrangement" }).waitFor();
    for (const configuration of sequence) {
      const times = await page.evaluate(async () => {
        const findButton = (label) => Array.from(document.querySelectorAll("#compose button"))
          .find((button) => button.textContent === label);
        const timing = window.searchTiming = {};
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error("The strategy did not return a proposal")), 8000);
          const observer = new MutationObserver(() => {
            if (!findButton("Accept arrangement")) return;
            clearTimeout(timeout);
            timing.commit = performance.now();
            observer.disconnect();
            resolve();
          });
          observer.observe(document.querySelector("#compose"), { subtree: true, childList: true });
          timing.start = performance.now();
          findButton("Optimize arrangement").click();
        });
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const frame = performance.now() - timing.start;
        findButton("Reject arrangement").click();
        await new Promise(requestAnimationFrame);
        return { kernel: timing.kernel, score: timing.score, dispatchToResult: timing.workerResult - timing.start,
          commit: timing.commit - timing.start, frame };
      });
      output.push({ size, ...configuration, ...times });
    }
    await page.close();
  }
} finally {
  await browser.close();
}
await writeFile(folder + "/responsiveness.json", JSON.stringify(output, null, 2) + "\n");
