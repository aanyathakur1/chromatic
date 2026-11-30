# Chromatic

**The mathematics of taste.**

[Open the live application](https://chromatic-three.vercel.app/) · [Technical case study](docs/CASE_STUDY.md)

Chromatic is a computational creative direction tool for understanding, comparing, and sequencing photographs. When a group of images feels coherent, its palette and tone can help explain what holds it together. Chromatic makes those features visible and gives you controls for deciding which similarities matter.

Photographers and collection curators can shortlist images for a series. Designers, visual artists, and creative directors can study references, test a candidate image against an established direction, and compare different contact-sheet arrangements.

![Chromatic landing page with the wordmark, tagline, and Studio entry](docs/assets/landing-page.png)

## Explore the Studio

| Workspace | What you can do |
| --- | --- |
| **Collection** | Build a contact sheet of up to 24 JPEG, PNG, or WebP photos, or load one of three bundled sample collections. |
| **Analysis** | Inspect proportional palettes, brightness, saturation, light–dark contrast, and a blue–yellow warmth proxy. Explore the individual palette colors on the interactive Color Map. |
| **Match** | Rank candidate photos against the reference collection. Inspect six score components, choose a preset or set your own weights, and promote candidates into the collection. |
| **Compose** | Edit a three-column grid, lock positions, and compare your layout with a proposal optimized for Cohesive, Balanced, or Dynamic transitions. Export a cropped PNG contact sheet. |
| **Visual Fingerprint** | Turn the Analysis profile into a deterministic 24,000-particle artwork and export it as a PNG artwork or poster. |

![Analysis showing Afterglow's proportional collection palette, light and tone readings, and interactive Color Map](docs/assets/analysis-color-map.png)

![Compose comparing the original and optimized arrangements of six Afterglow photographs](docs/assets/compose-comparison.png)

![Visual Fingerprint artwork generated from the Afterglow collection](docs/assets/visual-fingerprint.png)

See the [full Studio screenshot gallery](docs/CASE_STUDY.md#studio-gallery).

## How it works

Next.js exports a static site. React manages the workspace, Canvas handles image sampling and export, and two Web Workers handle photo analysis and composition search. The TypeScript algorithms run on plain values and typed arrays, so the same methods can be tested independently of the UI.

Analysis uses alpha-weighted sRGB samples and seeded clustering in CIELAB to estimate palette coverage and tonal statistics. Match combines perceptual color distances, projected palette transport, and four tone and color measurements. Compose scores neighbor transitions, row and column balance, and clustering. It compares independent greedy and simulated-annealing searches from the current arrangement. [Architecture and mathematical methods](docs/CASE_STUDY.md)

## What the experiments found

- The Phase 5C annealer reached the exhaustive optimum in **720 of 720 unlocked six-photo trials** under the tested objectives. [Phase 5C composition data](docs/evaluation/compose.json.gz)
- In Phase 5D, the hybrid improved on annealing alone in **1,516 of 7,200 paired trials** and tied the other 5,684 within the study tolerance. Trials included unlocked grids and grids with their first and last slots locked. [Phase 5D strategy study](docs/evaluation/refinement/README.md#composition)
- The median Match score for **27 exact reversals of already sampled rasters** rose from **95.14 to 100**. A stronger edit scored below its weaker counterpart in all **216 controlled comparisons** in each build. [Phase 5D pixel-order study](docs/evaluation/refinement/README.md#pixel-order-and-match)
- Fingerprint model hashes matched across **210 of 210** combined filename and photo-order checks on seven fixtures. [Phase 5C fingerprint data](docs/evaluation/fingerprints.json)

These experiments measure the software on defined fixtures. Aesthetic choices remain with the person using the tool. Color and tone profiles omit subjects, narrative, crop, and fine detail. The grid objective is a heuristic, and benchmark coverage centers on Chromium. [Limitations and future research](docs/CASE_STUDY.md#limitations-and-future-research)

## Privacy

The host serves the application and bundled examples. Studio processes user photos, previews, and computed features in the browser. The workspace and preferences persist in this browser’s origin-scoped IndexedDB. Use **Local data → Clear all workspace data** to remove both photo sets and reset preferences. Browser storage eviction or clearing site data can remove a saved workspace. [Storage architecture](PROJECT.md#local-workspace-storage)

## Run locally

Use Node.js 22.18 or later. Open the URL printed by Next.js and choose **Enter Studio**.

```sh
npm ci
npm run dev
```

Run the static export and checks from the repository root.

```sh
npm run lint
npm test
npm run build
npm run typecheck
python3 -m http.server 4173 --bind 127.0.0.1 --directory out
```

With that server running, use a local Chromium binary and run the integration suite in a second terminal.

```sh
npm install --prefix /tmp/chromatic-browser playwright-core@1.65.1
PLAYWRIGHT_MODULE=/tmp/chromatic-browser/node_modules/playwright-core/index.mjs \
  CHROMIUM_PATH=/usr/bin/chromium \
  node --test tests/studio.browser.mjs tests/fingerprint.browser.mjs
```

The experiment reports include fixture definitions, seeds, raw data, and reproduction commands. For historical Phase 5C numbers, run the evaluation harness from commit `99387c4`, which contains the harness, and serve its export. The evaluated application revision is `833dce6`. Phase 5D uses `99387c4` as its comparison baseline and the feature-freeze build for the revised side. Use scratch output paths for the evaluation harnesses and an isolated checkout at `833dce6` for the geometry contact sheets. [Phase 5C reproduction](docs/evaluation/README.md#reproduce) · [Phase 5D reproduction](docs/evaluation/refinement/README.md#reproduce) · [Geometry study](docs/phase-5b-geometry/README.md#reproduce-the-contact-sheets)

## Credits and licensing

The Afterglow, Blue Hour, and Chroma photographs come from Wikimedia Commons via Moquette Backgrounds. Each photograph retains its own Creative Commons license, including ShareAlike terms where specified. The Studio captures show the credited images with display resizing and, in some views, center cropping. The repository contains no project-wide source-code license. [Individual creators, sources, licenses, and modifications](public/samples/credits.html)

[Project specification](PROJECT.md) · [Design system](DESIGN.md)
