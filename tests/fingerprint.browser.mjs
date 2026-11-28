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
  await page.getByText("Sample collections", { exact: true }).evaluate((summary) => {
    summary.parentElement.open = true;
  });
  await page.getByRole("button", { name, exact: true }).click();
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
    assert.equal(await page.getByRole("button", { name: "Artwork PNG" }).count(), 0);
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
    const artwork = await png(page, "Artwork PNG");
    const poster = await png(page, "Poster PNG");
    assert.deepEqual(dimensions(artwork), [2400, 1040]);
    assert.deepEqual(dimensions(poster), [2400, 2800]);
    assert.deepEqual(await timings(page), initial);
    const outputPixels = await page.evaluate(async (encoded) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${encoded}`)).blob());
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let colored = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] !== 237 || pixels[i + 1] !== 237 || pixels[i + 2] !== 231) colored++;
      }
      return colored;
    }, artwork.toString("base64"));
    assert.ok(outputPixels > 5000);

    const map = page.locator(".scatter-sheet");
    const photoSelect = map.getByLabel("Photograph view");
    const detail = map.getByRole("status");
    const dots = map.locator(".scatter-control");
    const count = await dots.count();
    assert.ok(count >= 6);
    await dots.first().focus();
    assert.match(await detail.innerText(), /#[\da-f]{6}.+collection weight/i);
    const source = (await detail.innerText()).match(/of (.+?\.jpg)/)[1];
    await map.getByRole("button", { name: "Show source photograph" }).click();
    assert.match(await photoSelect.locator("option:checked").textContent(), new RegExp(source.replace(".", "\\.")));
    assert.ok(await dots.count() < count);
    assert.doesNotMatch(await detail.innerText(), /collection weight/);
    assert.equal(await dots.first().getAttribute("tabindex"), "0");
    await photoSelect.selectOption("");
    await dots.last().hover();
    assert.match(await detail.innerText(), /collection weight/);
    await photoSelect.selectOption({ index: 1 });
    await photoSelect.selectOption("");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const last = dots.last();
    const hit = last.locator("circle").last();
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
    assert.deepEqual(await png(page, "Artwork PNG"), artwork);
    assert.deepEqual(await png(page, "Poster PNG"), poster);

    const renamed = "Another collection";
    await nameInput.fill(renamed);
    assert.deepEqual(await png(page, "Artwork PNG"), artwork);
    assert.notDeepEqual(await png(page, "Poster PNG"), poster);
    await page.reload();
    await page.getByText("6 of 6 photographs analyzed.").waitFor();
    assert.equal(await nameInput.inputValue(), renamed);
    assert.deepEqual(await png(page, "Artwork PNG"), artwork);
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
    const originalNames = await sheet.locator(".photo-name").allTextContents();
    await page.getByText("Sample collections", { exact: true }).click();
    await page.getByRole("button", { name: "Blue Hour" }).click();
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
