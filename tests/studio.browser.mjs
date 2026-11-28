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
    await page.getByRole("link", { name: /^(Analyze collection|View analysis)$/ }).click();
    await page.getByText("1 of 1 photographs analyzed.").waitFor();
    await page.getByText(/The average tone/).waitFor();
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
    for (const [index, slider] of (await sliders.all()).entries()) {
      await slider.press(index === 2 ? "End" : "Home");
    }
    assert.deepEqual(await names(), ["pink.png", "neutral.png"]);
    assert.equal(await score("neutral.png"), 41.3);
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
    await page.getByText("Measurements").first().click();
    assert.ok(await page.locator(".photo-measurements dd:visible").count());
    await page.getByText("By photograph · 4").click();
    await open(/Match/);
    await upload("Add candidates", files.slice(4));
    await scoreCards().nth(4).waitFor();
    const sliders = () => page.getByRole("slider");
    await sliders().first().press("Home");
    await compareButton().click();
    assert.equal(await page.locator(".match-breakdown dd:visible").count(), 30);
    await saved();
    await page.reload();
    await scoreCards().nth(4).waitFor();
    assert.equal(await sliders().first().inputValue(), "0");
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
          cursor.update({ ...cursor.value, analysisVersion: 0 });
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

    await page.getByRole("button", { name: "Metric weights", exact: true }).click();
    assert.equal(await sliders().count(), 6);
    await page.getByRole("button", { name: "Metric weights", exact: true }).click();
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
