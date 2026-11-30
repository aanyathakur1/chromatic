const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
const base = process.env.STUDIO_URL ?? "http://127.0.0.1:4173";
try {
  for (const size of [6,24]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      window.measure = { jobs: [], storage: [], long: [], decode: [] };
      window.addEventListener("click", ({ target }) => {
        if (target.closest("button")?.textContent !== "Optimize arrangement") return;
        const start = performance.now();
        const measure = window.measure.proposal = { start };
        const decodeCount = window.measure.decode.length;
        const observer = new MutationObserver(() => {
          if (!Array.from(document.querySelectorAll("button")).some((button) =>
            button.textContent === "Accept arrangement")) return;
          observer.disconnect();
          measure.commit = performance.now() - start;
          measure.previewImages = document.querySelectorAll(".compose-pair img").length;
          measure.completeImages = Array.from(document.querySelectorAll(".compose-pair img"))
            .filter((image) => image.complete && image.naturalWidth > 0).length;
          measure.explicitDecodes = window.measure.decode.length - decodeCount;
          requestAnimationFrame(() => requestAnimationFrame(() => { measure.secondFrame = performance.now() - start; }));
        });
        observer.observe(document.querySelector("#compose"), { subtree: true, childList: true, characterData: true });
      }, { capture: true });
      new PerformanceObserver((list) => window.measure.long.push(...list.getEntries().map(({ duration }) => duration))).observe({ type: "longtask", buffered: true });
      const decode = HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode = async function () {
        const start = performance.now();
        try { return await decode.call(this); }
        finally { window.measure.decode.push(performance.now() - start); }
      };
      const tx = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (...args) {
        const start = performance.now();
        const transaction = tx.apply(this, args);
        transaction.addEventListener("complete", () => window.measure.storage.push([args[1] ?? "readonly", performance.now() - start, start]));
        return transaction;
      };
      const created = new WeakMap();
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args);
          created.set(this, performance.now());
        }
      };
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (...args) {
        const start = performance.now();
        const isCompose = Boolean(args[0]?.analyses);
        const proposal = isCompose && window.measure.proposal;
        if (proposal) {
          proposal.dispatch = start - proposal.start;
          proposal.workerAgeAtDispatch = start - created.get(this);
        }
        this.addEventListener("message", ({ data }) => {
          const elapsed = performance.now() - start;
          window.measure.jobs.push([isCompose ? "compose" : "analysis", elapsed]);
          if (proposal) {
            proposal.workerResult = performance.now() - proposal.start;
            proposal.workerRuntime = data.result?.runtimeMs;
          }
        }, { once: true, capture: true });
        const result = send.apply(this, args);
        if (proposal) proposal.postMessage = performance.now() - start;
        return result;
      };
    });
    await page.goto(base + "/studio/");
    await page.getByRole("button", { name: "Add photographs" }).waitFor();
    const payloads = await page.evaluate((size) => Array.from({length: size}, (_, image) => {
      const canvas = document.createElement("canvas");
      canvas.width = 3000; canvas.height = 2000;
      const ctx = canvas.getContext("2d");
      const gradient = ctx.createLinearGradient(0, 0, 3000, 2000);
      gradient.addColorStop(0, `hsl(${image * 65 % 360} 75% ${20 + image % 6 * 6}%)`);
      gradient.addColorStop(1, `hsl(${(image * 33 + 65) % 360} 40% 75%)`);
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, 3000, 2000);
      return canvas.toDataURL("image/jpeg", .9).split(",")[1];
    }), size);
    const files = payloads.map((payload, i) => ({name: `Photo ${i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(payload, "base64")}));
    const stamp = () => page.evaluate(() => performance.now());
    const ready = () => page.waitForFunction(() => document.querySelector(".workspace-status")?.textContent === "", null, { polling: "raf" });
    const elapsed = async (fn) => { const start = await stamp(); await fn(); return Math.round(await stamp() - start); };
    const nav = (section) => page.getByRole("navigation", {name:"Studio sections"}).getByRole("link", {name:section, exact:true});
    await page.evaluate(() => { window.measure.long = []; window.measure.storage = []; });
    const upload = await elapsed(async () => {
      await page.locator("#collection input[type=file]").setInputFiles(files);
      await page.getByText(new RegExp(`${size} / 24 photographs`)).waitFor();
    });
    const analysis = await elapsed(async () => {
      await page.getByRole("link", {name:"Analyze collection"}).click();
      await page.getByText(`${size} of ${size} photographs analyzed.`, { exact: true }).waitFor();
    });
    await nav("Match").click();
    const candidateUploadAnalysis = await elapsed(async () => {
      await page.locator("#match input[type=file]").setInputFiles(files);
      await page.waitForFunction((size) => document.querySelectorAll(".match-score strong").length === size, size);
    });
    await ready();
    const stage = await page.evaluate(() => window.measure);
    await page.evaluate(() => { window.measure.storage = []; window.measure.long = []; });
    // In-page timings from input dispatch through the next painted frame, avoiding driver round trips.
    const weights = await page.evaluate(async () => {
      const slider = document.querySelector("#match input[type=range]");
      const timings = [];
      for (let i = 0; i < 10; i++) {
        const start = performance.now();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(slider, String(45 + i * 3));
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
        timings.push(performance.now() - start);
      }
      if (!slider.getAttribute("aria-valuetext").startsWith("72 relative weight")) {
        throw new Error("The weight update did not reach the Studio.");
      }
      return timings;
    });
    const navigation = [];
    for (const name of ["Collection","Analysis","Match","Compose"]) navigation.push(await page.evaluate(async (name) => {
      const start = performance.now();
      document.querySelector(`.workspace-index a[href="#${name.toLowerCase()}"]`).click();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return performance.now() - start;
    }, name));
    const move = await page.evaluate(async () => {
      const start = performance.now();
      document.querySelector('[aria-label^="Move position 1,"]').click();
      await new Promise(requestAnimationFrame);
      document.querySelector('[aria-label^="Swap with position 2,"]').click();
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
      return performance.now() - start;
    });
    const optimization = await elapsed(async () => {
      await page.getByRole("button",{name:"Optimize arrangement"}).click();
      await page.getByRole("button",{name:"Accept arrangement"}).waitFor();
    });
    const optimizer = await page.getByText(/swaps tried/).textContent();
    await ready();
    await page.waitForFunction(() => window.measure.proposal?.secondFrame != null);
    const interaction = await page.evaluate(() => window.measure);
    const restoreStart = Date.now();
    await page.reload();
    await page.getByRole("button",{name:"Optimize arrangement"}).waitFor();
    const restore = Date.now() - restoreStart;
    const restoreStorage = await page.evaluate(() => window.measure.storage);
    const med = (items) => Math.round([...items].sort((a,b) => a-b)[Math.floor(items.length/2)] ?? 0);
    const writes = (data) => data.storage.filter(([mode]) => mode === "readwrite").map(([,ms]) => ms);
    console.log(JSON.stringify({ size, upload, analysis, candidateUploadAnalysis, decodeMedian: med(stage.decode),
      analysisRoundTripMedian: med(stage.jobs.filter(([kind]) => kind === "analysis").map(([, ms]) => ms)),
      proposal: interaction.proposal,
      proposalWrites: interaction.storage.filter(([mode, , start]) => mode === "readwrite" && start >= interaction.proposal.start &&
        start < interaction.proposal.start + interaction.proposal.commit).length,
      navigation: navigation.map(Math.round), weightsMedian: med(weights), move: Math.round(move), optimization, optimizer,
      composeRoundTrip: Math.round(interaction.jobs.find(([kind]) => kind === "compose")[1]),
      importingWrites: writes(stage).length, importingWriteMedian: med(writes(stage)),
      interactionWrites: writes(interaction).length, interactionWriteMedian: med(writes(interaction)),
      restore, restoreStorage: restoreStorage.map(([mode, ms]) => [mode, Math.round(ms)]),
      importingLongTasks: stage.long.map(Math.round), interactionLongTasks: interaction.long.map(Math.round) }));
    await page.close();
  }
} finally { await browser.close(); }
