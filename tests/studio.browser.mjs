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
    const page = await browser.newPage();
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
    const candidate = (name) => page.locator(".match-result").filter({ has: heading(name) });
    const score = async (name) => Number(await candidate(name).locator(".match-score strong").textContent());
    const names = () => page.locator(".match-result h4").allTextContents();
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
    await candidate("neutral.png").getByText("Component scores").click();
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
