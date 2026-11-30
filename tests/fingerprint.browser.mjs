import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const base = process.env.STUDIO_URL ?? "http://127.0.0.1:4173";
const executablePath = process.env.CHROMIUM_PATH ?? "/usr/bin/chromium";
const screenshotDir = process.env.STUDIO_SCREENSHOT_DIR;
const studio = `${base}/studio/`;

async function navigation(page, name) {
  await page.getByRole("navigation", { name: "Studio sections" }).getByRole("link", { name, exact: true }).click();
}

async function sample(page, name, replacing = false) {
  const study = page.getByText("Sample collections", { exact: true });
  const select = page.getByRole("button", { name, exact: true });
  await study.waitFor();
  if (!await select.isVisible()) await study.click();
  await select.click();
  if (replacing) await page.getByRole("button", { name: "Replace with sample" }).click();
  await page.getByText("6 of 6 photographs analyzed.").waitFor();
}

async function png(page, name) {
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  return readFile(await (await downloading).path());
}

async function timings(page) {
  await page.waitForFunction(() => performance.getEntriesByName("chromatic-fingerprint-draw").length > 0);
  return page.evaluate(() => {
    const metrics = {};
    for (const stage of ["generation", "draw"]) {
      const entries = performance.getEntriesByName(`chromatic-fingerprint-${stage}`);
      metrics[stage] = entries.at(-1)?.duration;
      metrics[`${stage}Samples`] = entries.map(({ duration }) => duration);
    }
    return metrics;
  });
}

const dimensions = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)];
const samples = ["Afterglow", "Blue Hour", "Chroma"];

test("sample photos drive the fingerprint, interactive map and deterministic exports on desktop and mobile", async () => {
  const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, hasTouch: true });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(studio);
    await navigation(page, "Analysis");
    assert.equal(await page.getByRole("button", { name: "Export artwork" }).count(), 0);
    await navigation(page, "Collection");

    for (const [index, name] of samples.entries()) {
      await sample(page, name, index > 0);
      const art = page.locator(".fingerprint-sheet");
      await art.waitFor();
      if (screenshotDir) {
        await art.screenshot({ path: join(screenshotDir, `fingerprint-${name.toLowerCase().replaceAll(" ", "-")}.png`) });
      }
      assert.equal(await page.getByLabel("Collection name").inputValue(), name);
      if (index < samples.length - 1) await navigation(page, "Collection");
    }

    await page.reload();
    await page.getByText("6 of 6 photographs analyzed.").waitFor();
    const initial = await timings(page);
    assert.ok(initial.generation >= 0 && initial.draw >= 0);
    console.log("Fingerprint Chromium · 6 references", JSON.stringify(initial));

    const nameInput = page.getByLabel("Collection name");
    await nameInput.fill("Studio proof / 06");
    const artwork = await png(page, "Export artwork");
    const poster = await png(page, "Export poster");
    assert.deepEqual(dimensions(artwork), [2400, 1040]);
    assert.deepEqual(dimensions(poster), [2400, 2800]);
    assert.deepEqual(await timings(page), initial);
    const fidelity = await page.evaluate(async ([artwork, poster]) => {
      const canvas = document.createElement("canvas");
      canvas.width = 240;
      canvas.height = 104;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      async function read(encoded, crop) {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${encoded}`)).blob());
        ctx.drawImage(bitmap, ...crop, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      }
      const art = await read(artwork, [0, 0, 2400, 1040]);
      const mounted = await read(poster, [120, 665, 2160, 936]);
      ctx.drawImage(document.querySelector(".fingerprint-sheet canvas"), 0, 0, canvas.width, canvas.height);
      const preview = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let colored = 0;
      let posterError = 0;
      let previewError = 0;
      for (let i = 0; i < art.length; i += 4) {
        if (art[i] !== art[0] || art[i + 1] !== art[1] || art[i + 2] !== art[2]) colored++;
        for (let channel = 0; channel < 3; channel++) {
          posterError += Math.abs(art[i + channel] - mounted[i + channel]);
          previewError += Math.abs(art[i + channel] - preview[i + channel]);
        }
      }
      const channels = art.length * 0.75;
      return { colored, posterError: posterError / channels, previewError: previewError / channels };
    }, [artwork, poster].map((buffer) => buffer.toString("base64")));
    assert.ok(fidelity.colored > 1800, `Artwork has only ${fidelity.colored} non-background pixels`);
    assert.ok(fidelity.posterError < 3, `Artwork and poster plate mean pixel error: ${fidelity.posterError}`);
    assert.ok(fidelity.previewError < 3, `Artwork and preview mean pixel error: ${fidelity.previewError}`);

    const map = page.locator(".scatter-sheet");
    const picker = map.getByRole("group", { name: "Photograph view" });
    const allPhotos = picker.getByRole("button", { name: "All photographs" });
    const detail = map.getByRole("status");
    const dots = map.locator(".scatter-control");
    const count = await dots.count();
    const fixedPoint = await dots.first().locator(".scatter-point").getAttribute("cx");
    await map.getByRole("button", { name: "Zoom to colors" }).click();
    await map.getByText(/Zoomed to collection colors/).waitFor();
    assert.notEqual(await dots.first().locator(".scatter-point").getAttribute("cx"), fixedPoint);
    assert.ok(count >= 6);
    await dots.first().focus();
    assert.match(await detail.innerText(), /#[\da-f]{6}[\s\S]+collection weight/i);
    await dots.first().press("ArrowRight");
    assert.equal(await dots.nth(1).getAttribute("tabindex"), "0");
    assert.equal(await dots.first().getAttribute("tabindex"), "-1");
    const source = (await detail.innerText()).match(/Photograph (\d+)/)[1];
    const sourceButton = picker.getByRole("button", { name: `Photograph ${source}`, exact: true });
    const detailPhoto = map.getByRole("img", { name: `Source photograph ${source}` });
    assert.equal(await detailPhoto.getAttribute("src"), await sourceButton.locator("img").getAttribute("src"));
    await map.getByRole("button", { name: "Show source photograph" }).click();
    assert.equal(await sourceButton.getAttribute("aria-pressed"), "true");
    assert.equal(await sourceButton.evaluate(el => el === document.activeElement), true);
    assert.ok(await dots.count() < count);
    await map.getByText(/Zoomed to photograph/).waitFor();
    await map.getByRole("button", { name: "Fixed scale" }).click();
    await map.getByText(/Fixed scale · 240/).waitFor();
    assert.match(await detail.innerText(), /collection weight/);
    await map.getByText("Color Map technical details", { exact: true }).click();
    assert.match(await map.locator("details").innerText(), /a\* -?[\d.]+ · b\* -?[\d.]+/);
    await allPhotos.click();
    // Move over an exposed dot so the preview comes from a real pointer hit.
    await dots.last().hover();
    assert.match(await detail.innerText(), /collection weight/);
    await picker.getByRole("button", { name: "Photograph 1", exact: true }).click();
    assert.equal(await dots.count(), 5);
    await allPhotos.click();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const hit = dots.last().locator("circle").last();
    await hit.scrollIntoViewIfNeeded();
    const bounds = await hit.boundingBox();
    await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    assert.match(await detail.innerText(), /#[\da-f]{6}/i);
    await map.getByLabel("Inspect a plotted color").selectOption({ index: 2 });
    assert.match(await detail.innerText(), /\.jpg/);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    assert.deepEqual(await png(page, "Export artwork"), artwork);
    assert.deepEqual(await png(page, "Export poster"), poster);

    const renamed = "Another collection";
    await nameInput.fill(renamed);
    assert.deepEqual(await png(page, "Export artwork"), artwork);
    assert.notDeepEqual(await png(page, "Export poster"), poster);
    await page.reload();
    await page.getByText("6 of 6 photographs analyzed.").waitFor();
    assert.equal(await nameInput.inputValue(), renamed);
    assert.deepEqual(await png(page, "Export artwork"), artwork);
    if (screenshotDir) {
      await page.locator(".fingerprint-sheet").screenshot({ path: join(screenshotDir, "fingerprint-mobile.png") });
    }

    await navigation(page, "Match");
    await page.locator(".match-score").nth(2).waitFor();
    assert.equal(await page.locator(".match-score").count(), 3);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test("sample replacement preserves photo sets on cancel or load failure and profiles 24 references", async () => {
  const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(studio);
    await sample(page, "Afterglow");
    await navigation(page, "Collection");
    const sheet = page.getByRole("list", { name: "Photographic contact sheet" });
    const photoNames = sheet.locator(".photo-name");
    await photoNames.nth(5).waitFor({ state: "attached" });
    const originalNames = await photoNames.allTextContents();
    assert.equal(originalNames.length, 6);
    const blueHour = page.getByRole("button", { name: "Blue Hour" });
    if (!await blueHour.isVisible()) await page.getByText("Sample collections", { exact: true }).click();
    await blueHour.click();
    const confirm = page.getByRole("group", { name: "Confirm sample replacement" });
    await confirm.getByRole("button", { name: "Cancel" }).click();
    assert.deepEqual(await sheet.locator(".photo-name").allTextContents(), originalNames);

    await page.route("**/samples/blue-hour/old-fort-walls-puerto-rico.jpg", (route) => route.fulfill({ status: 503, body: "Unavailable" }));
    await page.getByRole("button", { name: "Blue Hour" }).click();
    await confirm.getByRole("button", { name: "Replace with sample" }).click();
    await page.getByRole("alert").getByText("A sample photograph is unavailable.").waitFor();
    assert.deepEqual(await sheet.locator(".photo-name").allTextContents(), originalNames);
    await navigation(page, "Match");
    await page.locator(".match-score").nth(2).waitFor();
    assert.equal(await page.locator(".match-score").count(), 3);
    await navigation(page, "Collection");

    const names = await page.locator(".collection-sheet .photo-frame img").evaluateAll((images) => images.map((image) => image.src));
    const buffers = await page.evaluate(async (urls) => Promise.all(urls.map(async (url) =>
      Array.from(new Uint8Array(await (await fetch(url)).arrayBuffer())))), names);
    const files = Array.from({ length: 18 }, (_, i) => ({
      name: `capacity-${i}.webp`, mimeType: "image/webp", buffer: Buffer.from(buffers[i % buffers.length]),
    }));
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add photographs", exact: true }).click();
    await (await chooser).setFiles(files);
    await page.getByText(/24 \/ 24 photographs/).waitFor();
    await navigation(page, "Analysis");
    await page.getByText("24 of 24 photographs analyzed.").waitFor();
    await page.reload();
    await page.getByText("24 of 24 photographs analyzed.").waitFor();
    const max = await timings(page);
    assert.ok(max.generation >= 0 && max.draw >= 0);
    console.log("Fingerprint Chromium · 24 references", JSON.stringify(max));
  } finally {
    await browser.close();
  }
});


test("coincident centers remain independently inspectable by keyboard and touch", async () => {
  const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 720 }, hasTouch: true });
    await page.goto(studio);
    const encoded = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 16;
      const context = canvas.getContext("2d");
      context.fillStyle = "#efefef";
      context.fillRect(0, 0, 16, 16);
      return canvas.toDataURL().split(",")[1];
    });
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add photographs", exact: true }).click();
    await (await chooser).setFiles(["one.png", "two.png"].map((name) => ({
      name, mimeType: "image/png", buffer: Buffer.from(encoded, "base64"),
    })));
    await page.getByRole("link", { name: "Analyze collection", exact: true }).click();
    await page.getByText("2 of 2 photographs analyzed.").waitFor();
    const map = page.locator(".scatter-sheet");
    const dots = map.locator(".scatter-control");
    assert.equal(await dots.count(), 2);
    for (const coord of ["cx", "cy", "r"]) {
      assert.equal(await dots.first().locator(".scatter-point").getAttribute(coord),
        await dots.last().locator(".scatter-point").getAttribute(coord));
    }
    const detail = map.getByRole("status");
    await dots.first().focus();
    assert.match(await detail.innerText(), /Photograph 1[\s\S]+50.0% collection weight/);
    await dots.first().press("ArrowRight");
    assert.match(await detail.innerText(), /Photograph 2/);
    await map.getByLabel("Inspect a plotted color").selectOption({ index: 1 });
    assert.match(await detail.innerText(), /Photograph 1/);
    await map.getByRole("button", { name: "Photograph 2", exact: true }).tap();
    assert.equal(await dots.count(), 1);
    const point = dots.first().locator("circle").last();
    await point.tap();
    assert.match(await detail.innerText(), /Photograph 2[\s\S]+50.0% collection weight/);
  } finally {
    await browser.close();
  }
});
