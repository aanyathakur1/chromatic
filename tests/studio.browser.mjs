import assert from "node:assert/strict";
import { test } from "node:test";

const base = process.env.STUDIO_URL ?? "http://127.0.0.1:4173";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");

test("Studio preserves local photo and match state across views and updates ranking in Chromium", async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const requests = [];
    const pageErrors = [];
    const messages = [];
    page.on("request", (request) => requests.push({ url: request.url(), method: request.method(), body: request.postData() }));
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.exposeFunction("recordAnalysisJob", (id) => messages.push(id));
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, transfer) {
        if (message?.pixels) void window.recordAnalysisJob(message.id);
        return send.call(this, message, transfer);
      };
    });

    await page.goto(base);
    await page.getByRole("link", { name: "Enter Studio", exact: true }).click();
    const open = (name) => page.getByRole("navigation", { name: "Studio sections" }).getByRole("link", { name }).click();
    const heading = (name) => page.getByRole("heading", { name, exact: true });
    const candidate = (name) => page.locator(".match-result").filter({ has: page.getByText(name, { exact: true }) });
    const score = async (name) => Number(await candidate(name).locator(".match-score strong").textContent());
    const names = () => page.locator(".match-result .photo-name").allTextContents();
    const png = async (name, fill) => ({
      name, mimeType: "image/png",
      buffer: Buffer.from(await page.evaluate((color) => {
        const canvas = document.createElement("canvas");
        canvas.width = 90;
        canvas.height = 60;
        const context = canvas.getContext("2d");
        if (color) {
          context.fillStyle = color;
          context.fillRect(0, 0, canvas.width, canvas.height);
        }
        return canvas.toDataURL().split(",")[1];
      }, fill), "base64"),
    });
    async function upload(button, files) {
      const chooser = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: button, exact: true }).click();
      await (await chooser).setFiles(files);
    }

    const reference = await png("reference.png", "#888");
    const neutral = await png("neutral.png", "#555");
    const pink = await png("pink.png", "#d03d75");
    const transparent = await png("transparent.png", null);
    await open(/Match/);
    await heading("Aesthetic match").waitFor();
    await page.getByText("Add reference photographs in Collection to compare candidates.").waitFor();
    await upload("Add candidates", [
      pink, neutral, transparent,
      { name: "invalid.png", mimeType: "image/png", buffer: Buffer.from("invalid") },
    ]);
    await page.getByRole("alert").getByText(/invalid.png/).waitFor();
    await page.getByText("This photograph has no visible pixels.").waitFor();
    await candidate("transparent.png").getByRole("button", { name: "Retry analysis" }).click();
    await page.waitForFunction(() => document.querySelector(".match-result .analysis-error")?.textContent.includes("no visible pixels"));
    await page.getByRole("button", { name: "Remove candidate transparent.png" }).click();
    await page.getByText("Awaiting an analyzed reference photograph.").first().waitFor();
    assert.equal(await page.locator(".match-score").count(), 0);

    await open(/Collection/);
    await heading("Contact sheet").waitFor();
    await upload("Add photographs", reference);
    assert.equal(await page.getByRole("button", { name: "Large", exact: true }).getAttribute("aria-pressed"), "true");
    await page.getByRole("link", { name: /^(Analyze collection|View analysis)$/ }).click();
    await page.getByText("1 of 1 photographs analyzed.").waitFor();
    await page.getByText(/Average brightness sits/).waitFor();
    await open(/Match/);
    await page.locator(".match-score").nth(1).waitFor();
    assert.deepEqual(await names(), ["neutral.png", "pink.png"]);
    assert.equal(await heading("Contact sheet").isVisible(), false);
    assert.equal(await heading("Visual DNA").isVisible(), false);
    assert.equal(messages.length, 5);
    const initial = await score("neutral.png");
    await candidate("neutral.png").getByText("Candidate details").click();
    assert.equal(await candidate("neutral.png").locator(".match-breakdown dd:visible").count(), 6);

    const sliders = page.getByRole("slider");
    const preset = page.getByLabel("Preset", { exact: true });
    assert.equal(await preset.inputValue(), "Balanced");
    assert.equal(await page.locator(".match-gallery-palette").count(), 2);
    for (const [name, values] of [
      ["Color first", [50, 30, 5, 5, 5, 5]],
      ["Light & mood", [10, 10, 30, 10, 30, 10]],
      ["Vibrancy", [20, 10, 10, 45, 10, 5]],
    ]) {
      await preset.selectOption(name);
      assert.deepEqual(await Promise.all((await sliders.all()).map((slider) => slider.inputValue())), values.map(String));
    }
    assert.notEqual(await score("neutral.png"), initial);
    for (const [index, slider] of (await sliders.all()).entries()) {
      await slider.press(index === 2 ? "End" : "Home");
    }
    assert.deepEqual(await names(), ["pink.png", "neutral.png"]);
    assert.equal(await score("neutral.png"), 41.3);
    assert.equal(await preset.inputValue(), "Custom");
    await open(/Compose/);
    await heading("Compose").waitFor();
    await open(/Analysis/);
    await heading("Visual DNA").waitFor();
    await page.goBack();
    await heading("Compose").waitFor();
    await page.goBack();
    await heading("Aesthetic match").waitFor();
    assert.deepEqual(await names(), ["pink.png", "neutral.png"]);
    assert.equal(await sliders.nth(2).inputValue(), "100");
    assert.equal(await candidate("neutral.png").locator(".match-breakdown dd:visible").count(), 6);
    await page.getByRole("button", { name: "Reset weights" }).click();
    assert.equal(await score("neutral.png"), initial);
    await page.getByRole("button", { name: "Add pink.png to collection" }).click();
    await page.getByText("2 of 2 analyzed").waitFor();
    assert.deepEqual(await names(), ["neutral.png"]);
    assert.notEqual(await score("neutral.png"), initial);
    assert.equal(messages.length, 5);

    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Match overflow at ${width}px`);
    }
    await open(/Collection/);
    await page.getByRole("img", { name: "pink.png" }).waitFor();
    assert.equal(await page.getByRole("list", { name: "Photographic contact sheet" }).getByRole("listitem").count(), 2);
    await page.getByRole("button", { name: "Remove pink.png" }).click();
    await open(/Match/);
    assert.equal(await score("neutral.png"), initial);
    await open(/Collection/);
    await page.getByRole("button", { name: "Clear collection" }).click();
    await page.getByRole("button", { name: "Clear photos" }).click();
    await open(/Match/);
    await page.getByText("Awaiting an analyzed reference photograph.").waitFor();
    assert.deepEqual(await names(), ["neutral.png"]);
    assert.equal(await page.locator(".match-score").count(), 0);
    assert.equal(messages.length, 5);
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(requests.filter(({ url, method, body }) => body !== null ||
      !["GET", "HEAD"].includes(method) || !(url.startsWith(base + "/") || url.startsWith("blob:"))), []);
    assert.ok(requests.some(({ url }) => url.includes("/_next/static/") && url.endsWith(".js")));
  } finally {
    await browser.close();
  }
});

test("Studio restores local data across reloads and Chromium restarts", async () => {
  const { mkdtemp, mkdir, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const profile = await mkdtemp(join(tmpdir(), "chromatic-profile-"));
  const launch = () => chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
    args: ["--no-sandbox"],
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });

  let context;
  try {
    context = await launch();
    let page = context.pages()[0];
    const open = (name) => page.getByRole("navigation", { name: "Studio sections" }).getByRole("link", { name }).click();
    const saved = () => page.waitForFunction(() => document.querySelector(".workspace-status")?.textContent === "");
    const scoreCards = () => page.locator(".match-score strong");
    const compareButton = () => page.getByRole("button", { name: "Comparison", exact: true });
    async function upload(button, files) {
      const chooser = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: button, exact: true }).click();
      await (await chooser).setFiles(files);
    }

    await page.goto(base + "/studio/");
    const fixtures = await page.evaluate(() => Array.from({ length: 9 }, (_, index) => {
      const canvas = document.createElement("canvas");
      canvas.width = 240;
      canvas.height = 150;
      const ctx = canvas.getContext("2d");
      const sky = ctx.createLinearGradient(0, 0, 0, 150);
      sky.addColorStop(0, `hsl(${190 + index * 13} 43% 49%)`);
      sky.addColorStop(1, `hsl(${25 + index * 11} 58% 78%)`);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 240, 150);
      for (let ridge = 0; ridge < 3; ridge++) {
        ctx.fillStyle = `hsl(${170 + index * 17 + ridge * 15} 25% ${45 - ridge * 11}%)`;
        ctx.beginPath();
        ctx.moveTo(0, 150);
        for (let x = 0; x <= 240; x += 8) {
          ctx.lineTo(x, 85 + ridge * 17 + Math.sin((x + index * 11) / 29 + ridge * 2) * 17
            + Math.sin(x / 7 + index) * 2.5);
        }
        ctx.lineTo(240, 150);
        ctx.fill();
      }
      return canvas.toDataURL().split(",")[1];
    }));
    const files = fixtures.map((data, index) => ({
      name: `Study ${index + 1}.png`, mimeType: "image/png", buffer: Buffer.from(data, "base64"),
    }));
    await upload("Add photographs", files.slice(0, 4));
    await page.getByRole("button", { name: "Large", exact: true }).click();
    await page.getByRole("link", { name: "Analyze collection" }).click();
    await page.getByText("4 of 4 photographs analyzed.").waitFor();
    await page.getByText("By photograph · 4").click();
    await page.locator(".photo-measurements").getByText("Measurements", { exact: true }).first().click();
    assert.ok(await page.locator(".photo-measurements dd:visible").count());
    await page.getByText("By photograph · 4").click();
    await open(/Match/);
    await upload("Add candidates", files.slice(4));
    await scoreCards().nth(4).waitFor();
    const sliders = () => page.getByRole("slider");
    const preset = () => page.getByLabel("Preset", { exact: true });
    await preset().selectOption("Light & mood");
    await saved();
    await page.reload();
    await scoreCards().nth(4).waitFor();
    assert.equal(await preset().inputValue(), "Light & mood");
    assert.equal(await sliders().nth(2).inputValue(), "30");
    await sliders().first().press("Home");
    await compareButton().click();
    assert.equal(await page.locator(".match-breakdown dd:visible").count(), 30);
    await saved();
    await page.reload();
    await scoreCards().nth(4).waitFor();
    assert.equal(await sliders().first().inputValue(), "0");
    assert.equal(await preset().inputValue(), "Custom");
    assert.equal(await compareButton().getAttribute("aria-pressed"), "true");
    await open(/Collection/);
    assert.equal(await page.getByRole("button", { name: "Large", exact: true }).getAttribute("aria-pressed"), "true");
    await page.getByRole("button", { name: "Remove Study 1.png", exact: true }).click();
    await open(/Match/);
    await page.getByRole("button", { name: "Add Study 5.png to collection" }).click();
    await page.getByText("4 of 4 analyzed", { exact: true }).waitFor();
    await saved();

    await context.close();
    context = await launch();
    let newWorkerJobs = 0;
    await context.exposeFunction("recordRestoredJob", () => newWorkerJobs++);
    await context.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, transfer) {
        if (message?.pixels) void window.recordRestoredJob();
        return send.call(this, message, transfer);
      };
    });
    page = context.pages()[0];
    await page.goto(base + "/studio/");
    await scoreCards().nth(3).waitFor();
    assert.equal(await scoreCards().count(), 4);
    assert.equal(await sliders().first().inputValue(), "0");
    assert.equal(await preset().inputValue(), "Custom");
    assert.equal(await newWorkerJobs, 0);
    await open(/Collection/);
    await page.getByRole("img", { name: "Study 5.png" }).waitFor();
    assert.equal(await page.getByRole("img", { name: "Study 1.png" }).count(), 0);
    assert.ok(await page.getByRole("img", { name: "Study 5.png" }).evaluate((img) =>
      img.decode().then(() => img.src.startsWith("blob:") && img.naturalWidth > 0)));
    await page.getByRole("button", { name: "Compact", exact: true }).click();

    // Simulate a deployment with a newer analysis cache format.
    await saved();
    await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open("chromatic-studio");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("photos", "readwrite");
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
        const records = transaction.objectStore("photos").openCursor();
        records.onsuccess = () => {
          const cursor = records.result;
          if (!cursor) return;
          // These transparent pixels cannot produce an analysis. Migration must decode the original.
          cursor.update({ ...cursor.value, analysisVersion: 1, pixels: new Uint8ClampedArray(4) });
          cursor.continue();
        };
      };
    }));
    await page.reload();
    await page.getByRole("img", { name: "Study 5.png" }).waitFor();
    await open(/Match/);
    await scoreCards().nth(3).waitFor();
    await page.waitForFunction(() => document.querySelectorAll(".match-score strong").length === 4);
    assert.equal(newWorkerJobs, 8);
    await saved();
    const regenerated = await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open("chromatic-studio");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const read = db.transaction("photos").objectStore("photos").getAll();
        read.onerror = () => { db.close(); reject(read.error); };
        read.onsuccess = () => {
          db.close();
          resolve(read.result.filter((photo) => photo.analysisVersion === 2 &&
            photo.result?.analysis && photo.pixels.length > 4).length);
        };
      };
    }));
    assert.equal(regenerated, 8);

    const screenshots = process.env.STUDIO_SCREENSHOT_DIR;
    if (screenshots) await mkdir(screenshots, { recursive: true });
    for (const [width, height] of [[1440, 900], [1280, 800], [768, 900], [390, 844], [320, 700]]) {
      await page.setViewportSize({ width, height });
      for (const section of ["Collection", "Analysis", "Match"]) {
        await open(section);
        if (section === "Match") await page.getByRole("button", { name: "Gallery", exact: true }).click();
        await saved();
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        assert.ok(await page.evaluate(() =>
          document.documentElement.scrollWidth <= innerWidth && devicePixelRatio === 1 &&
          visualViewport.scale === 1), `${section} overflow or non-default scale at ${width}px`);
        if (width >= 1280 && section === "Match") {
          assert.ok(await page.evaluate(() =>
            [...document.querySelectorAll(".match-sliders input, .match-result:nth-child(-n+3) .match-score")]
              .every((item) => item.getBoundingClientRect().bottom <= innerHeight)));
        }
        if (screenshots && [1440, 1280, 390].includes(width)) {
          await page.screenshot({ path: join(screenshots, `${section.toLowerCase()}-${width}x${height}.png`) });
        }
      }
    }

    await page.getByRole("button", { name: "What matters to you", exact: true }).click();
    assert.equal(await sliders().count(), 6);
    await page.getByRole("button", { name: "What matters to you", exact: true }).click();
    assert.equal(await sliders().count(), 0);
    await open(/Collection/);
    await page.getByRole("button", { name: "Clear collection" }).click();
    await page.getByRole("button", { name: "Clear photos" }).click();
    await page.getByText("Your contact sheet is empty").waitFor();
    await saved();
    await page.reload();
    await page.getByText("Your contact sheet is empty").waitFor();
    await open(/Match/);
    assert.equal(await page.locator(".match-result").count(), 4);

    await page.getByText("Local data", { exact: true }).click();
    await page.getByRole("button", { name: "Clear all workspace data" }).click();
    await page.getByRole("button", { name: "Delete workspace data" }).click();
    await page.getByText("Your contact sheet is empty").waitFor();
    await saved();
    await page.reload();
    await page.getByText("Your contact sheet is empty").waitFor();
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(/Match/);
    assert.equal(await page.locator(".match-result").count(), 0);
    assert.equal(await sliders().first().inputValue(), "40");
  } finally {
    await context?.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test("Studio remains usable when IndexedDB is unavailable or full", async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });

  try {
    const unavailable = await browser.newPage();
    await unavailable.addInitScript(() => {
      Object.defineProperty(window, "indexedDB", { value: undefined });
    });
    await unavailable.goto(base + "/studio/");
    await unavailable.getByText(/Local workspace storage is unavailable/).waitFor();
    await unavailable.getByRole("button", { name: "Add photographs" }).waitFor();
    await unavailable.close();

    const full = await browser.newPage();
    const cdp = await full.context().newCDPSession(full);
    await cdp.send("Storage.overrideQuotaForOrigin", { origin: base, quotaSize: 1 });
    await full.goto(base + "/studio/");
    const png = await full.evaluate(() => {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#2445c6";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL().split(",")[1];
    });
    const chooser = full.waitForEvent("filechooser");
    await full.getByRole("button", { name: "Add photographs" }).click();
    await (await chooser).setFiles({ name: "local.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await full.getByText(/Local storage is full/).waitFor();
    await full.getByRole("img", { name: "local.png" }).waitFor();
  } finally {
    await browser.close();
  }
});

test("Compose migrates a version 1 workspace, edits layouts, runs the worker, and restores accepted state", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { analyzePixels } = await import("../src/domain/analysis.ts");
  const profile = await mkdtemp(join(tmpdir(), "chromatic-compose-"));
  const launch = () => chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
    args: ["--no-sandbox"],
    viewport: { width: 1440, height: 900 },
  });
  let context;
  try {
    context = await launch();
    let page = context.pages()[0];
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const colors = [[15, 18, 24], [255, 223, 67], [15, 18, 24], [255, 223, 67], [15, 18, 24], [255, 223, 67]];
    const analyses = colors.map((rgb) => analyzePixels(Uint8ClampedArray.of(...rgb, 255)));
    await page.goto(base);
    await page.evaluate(async ({ colors, analyses }) => {
      const records = await Promise.all(colors.map(async (rgb, index) => {
        const canvas = document.createElement("canvas");
        canvas.width = 90;
        canvas.height = 60;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = `rgb(${rgb.join(" ")})`;
        ctx.fillRect(0, 0, 90, 60);
        const preview = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        const pixels = ctx.getImageData(0, 0, 90, 60).data;
        // The saved thumbnail omits these details. Export must read the originals.
        ctx.fillStyle = "#ff0000";
        ctx.fillRect(0, 0, 15, 60);
        ctx.fillRect(75, 0, 15, 60);
        ctx.fillStyle = "#00ff00";
        ctx.fillRect(44, 29, 3, 3);
        const original = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        const id = String(index + 1);
        return { id, preview, file: new File([original], `Frame ${id}.png`, { type: "image/png" }),
          width: 90, height: 60, pixels,
          analysisVersion: 1, result: { id, analysis: analyses[index] } };
      }));
      await new Promise((resolve, reject) => {
        const request = indexedDB.open("chromatic-studio", 1);
        request.onerror = () => reject(request.error);
        request.onupgradeneeded = () => {
          const db = request.result;
          const { transaction } = request;
          const photos = db.createObjectStore("photos", { keyPath: "id" });
          for (const record of records) photos.put(record);
          photos.put({ ...records[0], id: "candidate", result: { ...records[0].result, id: "candidate" } });
          db.createObjectStore("workspace").put({
            revision: 4, references: records.map(({ id }) => id), candidates: ["candidate"],
            preferences: {
              section: "#collection", analysisEnabled: true, largePhotos: false, detailedMatch: true,
              weightsOpen: true, weights: { color: 20, distribution: 20, brightness: 30, saturation: 10, contrast: 10, warmth: 10 },
            },
          }, "current");
          transaction.onabort = () => reject(transaction.error);
        };
        request.onsuccess = () => { request.result.close(); resolve(); };
      });
    }, { colors, analyses });

    await page.addInitScript(() => {
      window.analysisJobs = 0;
      window.pauseComposition = false;
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, transfer) {
        if (message?.pixels) window.analysisJobs++;
        if (message?.analyses && window.pauseComposition) return;
        return send.call(this, message, transfer);
      };
    });
    const open = (name) => page.getByRole("navigation", { name: "Studio sections" }).getByRole("link", { name, exact: true }).click();
    const button = (name) => page.getByRole("button", { name, exact: typeof name === "string" });
    const names = () => page.locator(".compose-sheet img").evaluateAll((images) => images.map((img) => img.alt));
    const saved = () => page.waitForFunction(() => document.querySelector(".workspace-status")?.textContent === "");
    const gridTracks = (selector) => page.locator(selector).first().evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length);

    await page.goto(base + "/studio/");
    await button("Compact").waitFor();
    assert.equal(await button("Compact").getAttribute("aria-pressed"), "true");
    assert.equal(await gridTracks(".collection-sheet"), 6);
    await button("Large").click();
    assert.equal(await gridTracks(".collection-sheet"), 3);
    assert.match(await page.locator(".collection-sheet .photo-dimensions").first().textContent(), /^01 \/ 90 × 60$/);
    await open("Match");
    await page.locator(".match-score strong").waitFor();
    assert.equal(await page.getByRole("slider").first().inputValue(), "20");
    assert.equal(await page.getByLabel("Preset", { exact: true }).inputValue(), "Custom");
    await open("Compose");
    await page.getByRole("heading", { name: "Compose", exact: true }).waitFor();
    const collectionOrder = await names();
    await button(/Move position 2,/).press("Space");
    await button(/Swap with position 3,/).press("Space");
    assert.deepEqual((await names()).slice(0, 3), [collectionOrder[0], collectionOrder[2], collectionOrder[1]]);
    await page.locator(".compose-sheet .photo-frame").nth(1).dragTo(page.locator(".compose-sheet .photo-frame").nth(2));
    assert.deepEqual(await names(), collectionOrder);

    // Group the two visual profiles into rows to give Balanced room to improve.
    await button(/Move position 2,/).press("Space");
    await button(/Swap with position 5,/).press("Space");
    const initial = await names();
    await button(/Lock position 1,/).click();
    assert.ok(await button(/Move position 1,/).isDisabled());
    await button(/Lock position 6,/).click();
    await page.getByRole("radio", { name: /^Balanced/ }).check();
    const optimize = () => button("Optimize arrangement").click();
    await page.evaluate(() => { window.pauseComposition = true; });
    await optimize();
    await button("Cancel optimization").click();
    await page.getByText("Optimization canceled.").waitFor();
    assert.deepEqual(await names(), initial);
    await page.evaluate(() => { window.pauseComposition = false; });
    await optimize();
    await button("Accept arrangement").waitFor();
    await button("Reject arrangement").click();
    assert.deepEqual(await names(), initial);
    await optimize();
    const originalGrid = page.getByRole("list", { name: "Original arrangement", exact: true });
    const optimizedGrid = page.getByRole("list", { name: "Optimized arrangement", exact: true });
    await optimizedGrid.waitFor();
    const imageNames = (grid) => grid.locator("img").evaluateAll((images) => images.map((img) => img.alt));
    const after = await imageNames(optimizedGrid);
    assert.notDeepEqual(after, initial);
    assert.equal(after[0], initial[0]);
    assert.equal(after[5], initial[5]);
    assert.deepEqual([...after].sort(), [...initial].sort());
    assert.deepEqual(await imageNames(originalGrid), initial);
    const frame = async (grid) => grid.locator(".photo-frame").first().boundingBox();
    const beforeFrame = await frame(originalGrid);
    const afterFrame = await frame(optimizedGrid);
    assert.ok(Math.abs(beforeFrame.width - afterFrame.width) < 1 && Math.abs(beforeFrame.height - afterFrame.height) < 1);
    assert.equal(beforeFrame.y, afterFrame.y);
    assert.equal(await page.locator(".compose-caption").count(), 0);
    await button("Preview").click();
    await page.getByLabel("Preview arrangement").selectOption("Original");
    assert.deepEqual(await names(), initial);
    await page.getByLabel("Preview arrangement").selectOption("Optimized");
    assert.deepEqual(await names(), after);
    await button("Compare").click();
    await page.getByLabel("Crop", { exact: true }).selectOption("3:4");
    await page.getByRole("checkbox", { name: "Fit to screen" }).check();
    const cropped = await frame(optimizedGrid);
    assert.ok(Math.abs(cropped.width / cropped.height - 0.75) < 0.01);
    await page.getByLabel("Export arrangement").selectOption("Optimized");
    const downloadReady = page.waitForEvent("download");
    await button("Export composition as PNG").click();
    const download = await downloadReady;
    assert.equal(download.suggestedFilename(), "chromatic-composition.png");
    const pngBytes = await (await import("node:fs/promises")).readFile(await download.path());
    assert.equal(pngBytes.readUInt32BE(16), 3600);
    assert.equal(pngBytes.readUInt32BE(20), 3200);
    const cellColors = await page.evaluate(async (png) => {
      const image = new Image();
      image.src = "data:image/png;base64," + png;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 3;
      canvas.height = 4;
      const ctx = canvas.getContext("2d");
      for (let slot = 0; slot < 6; slot++) {
        const x = slot % 3;
        const y = Math.floor(slot / 3);
        ctx.drawImage(image, x * 1200 + 10, y * 1600 + 10, 1, 1, x, y, 1, 1);
        ctx.drawImage(image, x * 1200 + 600, y * 1600 + 800, 1, 1, x, y + 2, 1, 1);
      }
      const samples = ctx.getImageData(0, 0, 3, 4).data;
      return Array.from({ length: 12 }, (_, slot) => Array.from(samples.slice(slot * 4, slot * 4 + 3)));
    }, pngBytes.toString("base64"));
    assert.deepEqual(cellColors.slice(0, 6), after.map((filename) => colors[Number(filename.match(/\d+/)[0]) - 1]));
    assert.ok(cellColors.slice(6).every((rgb) => rgb.join(",") === "0,255,0"));
    const [beforeScore, afterScore] = (await page.locator(".compose-score-line strong").allTextContents()).map(Number);
    assert.ok(afterScore > beforeScore);
    await button("Accept arrangement").click();
    assert.deepEqual(await names(), after);
    await button("Edit").click();
    await button("Undo").click();
    assert.deepEqual(await names(), initial);
    await optimize();
    await button("Accept arrangement").click();
    await button("Reset layout").click();
    assert.deepEqual(await names(), collectionOrder);
    assert.equal(await button(/Unlock position/).count(), 0);
    await button("Undo").click();
    assert.deepEqual(await names(), after);
    assert.equal(await button(/Unlock position/).count(), 2);

    await button("Preview").click();
    await saved();
    await page.reload();
    await button("Preview").waitFor();
    assert.equal(await button("Preview").getAttribute("aria-pressed"), "true");
    assert.equal(await page.getByLabel("Crop", { exact: true }).inputValue(), "3:4");
    assert.ok(await page.getByRole("checkbox", { name: "Fit to screen" }).isChecked());
    assert.equal(await page.locator(".compose-caption").count(), 0);
    await button("Edit").click();
    await button(/Unlock position 1,/).waitFor();
    assert.deepEqual(await names(), after);
    assert.ok(await page.getByRole("radio", { name: /^Balanced/ }).isChecked());
    assert.equal(await page.evaluate(() => window.analysisJobs), 0);
    const version = await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open("chromatic-studio");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => { resolve(request.result.version); request.result.close(); };
    }));
    assert.equal(version, 2);
    await context.close();
    context = await launch();
    page = context.pages()[0];
    await page.goto(base + "/studio/");
    await button(/Unlock position 1,/).waitFor();
    assert.deepEqual(await names(), after);
    assert.ok(await page.getByRole("radio", { name: /^Balanced/ }).isChecked());

    // A Phase 4 version 2 manifest already has layout data and the old mode key.
    await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open("chromatic-studio", 2);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("workspace", "readwrite");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
        const store = tx.objectStore("workspace");
        const read = store.get("current");
        read.onsuccess = () => {
          const manifest = read.result;
          delete manifest.preferences.composeDisplay;
          delete manifest.preferences.matchPreset;
          manifest.preferences.composition.mode = "highContrast";
          store.put(manifest, "current");
        };
      };
    }));
    await page.reload();
    await button(/Unlock position 1,/).waitFor();
    assert.deepEqual(await names(), after);
    assert.ok(await page.getByRole("radio", { name: /^Dynamic/ }).isChecked());
    assert.equal(await page.getByLabel("Crop", { exact: true }).inputValue(), "4:3");
    assert.equal(await page.getByRole("checkbox", { name: "Fit to screen" }).isChecked(), false);
    await page.getByRole("checkbox", { name: "Fit to screen" }).check();

    await open("Collection");
    await button("Remove Frame 2.png").click();
    await open("Compose");
    await page.getByText(/Collection changes released locks/).waitFor();
    assert.equal((await names()).length, 5);
    assert.equal((await names())[0], after[0]);
    assert.equal(await button(/Unlock position 6,/).count(), 0);

    await open("Collection");
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 100;
      canvas.height = 80;
      const ctx = canvas.getContext("2d");
      for (const [i, color] of ["#5f7d9f", "#d29b6c", "#70934a", "#424764", "#e5cd90"].entries()) {
        ctx.fillStyle = color;
        ctx.fillRect(i * 20, 0, 20, 80);
      }
      return canvas.toDataURL().split(",")[1];
    });
    const chooser = page.waitForEvent("filechooser");
    await button("Add photographs").click();
    const longFilename = `Screenshot-${"reference-".repeat(15)}.png`;
    await (await chooser).setFiles(Array.from({ length: 19 }, (_, i) => ({
      name: i === 18 ? longFilename : `New ${i + 1}.png`, mimeType: "image/png", buffer: Buffer.from(png, "base64"),
    })));
    await page.getByText(/24 \/ 24 photographs/).waitFor();
    await page.setViewportSize({ width: 320, height: 700 });
    assert.ok(await page.locator(".collection-sheet .photo-name").last().evaluate((name) =>
      name.scrollWidth > name.clientWidth && name.clientWidth <= name.parentElement.clientWidth));
    await page.setViewportSize({ width: 1440, height: 900 });
    await open("Compose");
    await page.locator(".compose-sheet img").nth(23).waitFor();
    assert.equal((await names()).at(-1), longFilename);
    await optimize();
    await button("Accept arrangement").waitFor();
    await page.getByLabel("Crop", { exact: true }).selectOption("1:1");
    const stats = await page.getByText(/swaps tried/).textContent();
    t.diagnostic(`24 photographs in Chromium · ${stats}`);
    for (const [width, height] of [[1440, 900], [1280, 800], [768, 900], [390, 844], [320, 700]]) {
      await page.setViewportSize({ width, height });
      assert.equal(await gridTracks(".compose-sheet"), 3);
      const compareGrids = page.locator(".compose-pair .compose-sheet");
      assert.equal(await compareGrids.count(), 2);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      const first = await compareGrids.first().boundingBox();
      const second = await compareGrids.last().boundingBox();
      assert.ok(Math.abs(first.width - second.width) < 1 && second.x > first.x && second.y === first.y);
      assert.ok(await page.evaluate(() => devicePixelRatio === 1 && visualViewport.scale === 1));
      if (width >= 1280) assert.ok(first.y + first.height <= height, `Fit overflow at ${width}px`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Compose overflow at ${width}px`);
      assert.equal(await gridTracks(".compose-layout"), width > 850 ? 2 : 1);
    }
    await button("Controls").click();
    assert.ok(await page.locator(".compose-panel").evaluate((panel) => panel === document.activeElement));
    await button("Review grid").click();
    assert.ok(await button("Edit").evaluate((edit) => edit === document.activeElement));
    assert.deepEqual(errors, []);
  } finally {
    await context?.close();
    await rm(profile, { recursive: true, force: true });
  }
});
