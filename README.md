# Chromatic

Chromatic is a computational creative direction platform.

> The mathematics of taste.

## Preview locally

Use Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open the local URL printed by Next.js. The landing page links to the studio at `/studio/`. Add JPEG, PNG, or WebP files by browsing or dropping them onto the contact sheet upload area. Choose **Analyze collection** to see palettes, brightness, saturation, light–dark contrast, and blue–yellow warmth. Open **Match** to upload and rank separate candidates, inspect their compatibility with the analyzed reference collection, choose a preset or adjust what matters to you, and move a candidate into the collection. Photos, analysis, and preferences are saved locally in this browser on this device. Use **Local data → Clear all workspace data** to remove both photo sets and reset Studio preferences. **Clear collection** only clears the references.

In **Analysis**, use numbered photographs or the color list to inspect the Color Map. Choose **Zoom to colors** to fit the visible colors or **Fixed scale** to compare collections on the same scale. Tab to the plot and use the arrow keys to cycle through measured colors, including overlapping dots. **Light & tone** shows each photograph, the collection average, and a reading based on the measured values. Technical details explain the blue–yellow warmth scale and variation. Use **Export artwork** or **Export poster** to save the collection’s Visual Fingerprint as a PNG. The [Phase 5B.1 comparison](docs/phase-5b-refinement/README.md) includes before and after captures and the three artwork experiments.

Open **Compose** to sequence the reference photographs. In **Edit**, drag between unlocked slots or use **Move** and **Swap** with the keyboard. **Preview** shows the clean grid, and **Compare** puts the original and the proposed arrangement side by side after optimization. Choose **Cohesive**, **Balanced**, or **Dynamic**, optimize, and accept or reject the proposal. **Undo** restores the previous layout edit. **Reset layout** restores Collection order and unlocks positions.

Select a square, portrait, or landscape crop and use **Fit to screen** to see more of the sheet. **Export composition as PNG** saves the current arrangement from Edit, the shown arrangement from Preview, or the selected arrangement from Compare. Export uses the original files and the selected center crop. Scoring uses full-image color and tone. Compose order, locks, mode, and display preferences are stored locally, along with your Match preset or custom weights.

Scores combine Lab palette and tonal distances between neighbors, feature distribution across rows and columns, and clustering of similar photos. Each mode weights these terms and targets different neighbor contrast. Dynamic estimates a strong contrast target from the collection’s pairwise distances. A Web Worker compares best-improvement swaps with an independent seeded annealing search and offers the highest-scoring layout it finds, including the starting layout. The score is a heuristic for the selected mode. It uses cached Visual DNA and excludes subject matter and crop.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

In **Analysis**, name the collection, inspect its generative Visual Fingerprint, and download an artwork PNG or an editorial poster. The interactive **Color Map** lets you inspect measured palette centers and switch between the whole collection and a single photograph. Open **Sample collections** above the Collection contact sheet to load Afterglow, Blue Hour, or Chroma. Each uses six reference photos and three candidates. Studio asks for confirmation before replacing existing photographs. [Sample photography credits](public/samples/credits.html)

The webpack production build bundles both the analysis and composition workers and writes static files to `out/`. Serve that folder with a static HTTP server.

To run the Chromium integration test against the export, install Playwright Core into a temporary directory and use a local Chromium binary. Run the server and the test in separate terminals.

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory out
```

```sh
npm install --prefix /tmp/chromatic-browser --cache /tmp/chromatic-npm playwright-core
PLAYWRIGHT_MODULE=/tmp/chromatic-browser/node_modules/playwright-core/index.mjs \
  CHROMIUM_PATH=/usr/bin/chromium node --test tests/studio.browser.mjs tests/fingerprint.browser.mjs
```

The Chromium suite covers Color Map keyboard and touch inspection, coincident points, fingerprint export fidelity, Compose editing and export, presets, IndexedDB migration, and reopening. Set `STUDIO_SCREENSHOT_DIR` when running the Chromium test to capture the populated workspaces and the three sample fingerprints at desktop and phone sizes. See [PROJECT.md](PROJECT.md#phase-5b-visual-fingerprint) for the mathematical mappings and [Phase 5B.1 verification](PROJECT.md#phase-5b1-verification) for test and rendering results. Browser checks use Chromium, and the reading thresholds are editorial.

Run the profiling fixture against an export at `STUDIO_URL` with the same Playwright and Chromium settings.

```sh
PLAYWRIGHT_MODULE=/tmp/chromatic-browser/node_modules/playwright-core/index.mjs \
  STUDIO_URL=http://127.0.0.1:4173 node tests/studio-profile.mjs
```

The fixture logs one JSON record each for six and 24 references with an equal number of candidates. See the Phase 5A measurements in [PROJECT.md](PROJECT.md#phase-5a-performance-and-verification).

See the [Phase 5D refinement report](docs/evaluation/refinement/README.md) for the comparisons, limitations, and unlabeled contact sheets. See [PROJECT.md](PROJECT.md) for the architecture and roadmap and [DESIGN.md](DESIGN.md) for the visual system.

## Scientific evaluation

The [Phase 5C evaluation](docs/evaluation/README.md) compares composition algorithms and modes, measures Match and weight sensitivity, checks fingerprint geometry, and profiles Chromium. It includes raw results, fixture and seed definitions, and figures. To reproduce, serve the static export, run the two scripts under `scripts/evaluation/`, and regenerate summaries with the Python script using the [documented commands](docs/evaluation/README.md#reproduce).
