# Phase 5D · Evidence-based refinement and feature freeze

Chromatic · November 30, 2026 · Baseline `99387c4`

## Composition

The strategy comparison reuses Phase 5C’s 40 ordered reference fixtures and cached analyses, all three shipped objectives, and the original 30 seeds. Each fixture and mode was tested unlocked and with its first and last slots locked. All strategies ran against the same scorer and baseline objective definitions in this comparison. Greedy is deterministic and ran once per condition. The other methods used paired seeds. The separate annealing runs used 5,000 proposals. The shortened warm start used 2,000. Each runtime includes one objective setup.

| Strategy | Median gain over original, pts | Median time, ms | Better / tied / worse than paired annealing | Exact six-photo optima, unlocked |
| --- | ---: | ---: | ---: | ---: |
| Annealing | 2.165 | 11.55 | Baseline | 720 / 720 |
| Greedy | 1.956 | 2.06 | 56 / 63 / 121 | 18 / 24 |
| Best of independent greedy and annealing | 2.188 | 12.34 | 1,516 / 5,684 / 0 | 720 / 720 |
| Greedy initialization, 5,000 proposals | 2.188 | 12.46 | 2,622 / 3,095 / 1,483 | 720 / 720 |
| Greedy initialization, 2,000 proposals | 2.127 | 6.19 | 2,151 / 2,966 / 2,083 | 720 / 720 |

Greedy comparisons use seed 42 for the paired annealing row. Ties use a tolerance of 10⁻⁹ points. The median within-condition score range across seeds fell from 0.133 points to 0.027 with the independent searches. The worst observed range was 5.79 points for annealing and 4.59 for the independent searches. Greedy alone was fast but lost up to 5.82 points against the paired annealer. Greedy initialization sometimes beat both independent results, but its worst shortfall against annealing was 4.30 points at 5,000 proposals and 5.32 at 2,000.

The worker runs both searches independently from the original order and retains the highest score, with the original as first incumbent. The selected method never returned a lower score than its starting arrangement. All recorded orders preserved the tested locks and every index exactly once. This provides a deterministic, non-decreasing proposal under the active objective. Exact optimality was verified only for the unlocked six-photo fixtures.

For the final pipeline, a separate Chromium check replaced the worker kernel in the served Studio to run each strategy in rotation. It used two licensed diverse fixtures, Cohesive, seed 42, six recorded warm-worker repetitions per condition and one discarded warm-up. It kept the app’s comparison rendering and measured the in-page click through the second animation frame after the proposal appeared. Those timings include scheduling and are complementary to the fresh-workspace before/after measurements below.

| Search | Six-photo worker / second frame, ms | 24-photo worker / second frame, ms |
| --- | ---: | ---: |
| Phase 5C annealer and scorer | 8.2 / 29.4 | 103.6 / 143.2 |
| Annealing with cached pair penalties | 8.3 / 30.8 | 83.8 / 149.6 |
| Greedy | 0.7 / 28.9 | 53.9 / 103.2 |
| Best of independent searches | 13.6 / 47.0 | 94.0 / 125.8 |
| Greedy initialization, 5,000 | 8.1 / 29.9 | 90.1 / 118.5 |
| Greedy initialization, 2,000 | 3.7 / 29.2 | 67.3 / 119.5 |

The two warm-worker fixtures show the speed advantage of greedy and the cost of running both searches on small grids. Their second-frame times vary with rendering and browser scheduling. The broader strategy selection uses the paired objective results and the repeated full-workspace profile.

[Search trials](composition.json.gz) · [Studio strategy timings](responsiveness.json)

## Dynamic mode

Dynamic now targets the empirical 90th percentile of the collection’s unique photograph-pair distances, capped at 0.75. The percentile is the value at zero-based index `floor(0.90 × (n − 1))` in the sorted list of `n` pair distances. The same squared deviation discourages edges on either side of the target. The existing balance and clustering weights continue to shape the result.

The first study compared the fixed target, the 70th, 80th, and 90th percentiles, and the capped 80th percentile, using the Phase 5C annealer and 30 seeds. With licensed photos, the median neighbor distances were 0.416, 0.363, 0.385, 0.404, and 0.385, respectively. The lower percentiles lost more of Dynamic’s distinction from Balanced. A follow-up compared two capped upper percentiles with the fixed target, using the same profiles and the independent searches for every row. It used the first ten seeds, with 200 licensed and 200 synthetic layouts per row.

| Licensed layouts | Median target | Median neighbor distance | Median edge RMSE to chosen target | Neighbor distance above paired Balanced |
| --- | ---: | ---: | ---: | ---: |
| Cohesive | 0.000 | 0.247 | — | — |
| Balanced | 0.400 | 0.362 | — | — |
| Dynamic fixed | 0.750 | 0.417 | 0.346 | 180 / 200 |
| Dynamic capped 90th percentile | 0.469 | 0.406 | 0.084 | 124 / 200 |
| Dynamic capped 95th percentile | 0.501 | 0.412 | 0.108 | 141 / 200 |

The capped 90th percentile retains most of the fixed target’s typical contrast while reducing deviation from the target and preserving similar balance and clustering. On synthetic profiles its median neighbor distance was 0.496, versus 0.504 for fixed Dynamic and 0.395 for Balanced. Relative Dynamic exceeded Balanced less consistently than fixed Dynamic, and attainable mean neighbor distance can still fall below the target. The table compares raw neighbor distances and errors relative to each row’s chosen target. Overall scores from different objective definitions are on different scales.

### Unlabeled contact sheets

Every set uses the same six photographs, starting order, seed, and 4:3 crop. Each set includes four independently arranged sheets. Review the images before opening the [answer key](sheetKey.json). The Blue Hour set gives the same mean neighbor distance under Balanced and both Dynamic objectives. No human preference data was collected.

| Collection | Sheets |
| --- | --- |
| Afterglow | [A](contact-sheets/afterglow-a.png) · [B](contact-sheets/afterglow-b.png) · [C](contact-sheets/afterglow-c.png) · [D](contact-sheets/afterglow-d.png) |
| Blue Hour | [A](contact-sheets/blue-hour-a.png) · [B](contact-sheets/blue-hour-b.png) · [C](contact-sheets/blue-hour-c.png) · [D](contact-sheets/blue-hour-d.png) |
| Chroma | [A](contact-sheets/chroma-a.png) · [B](contact-sheets/chroma-b.png) · [C](contact-sheets/chroma-c.png) · [D](contact-sheets/chroma-d.png) |

[Target trials](dynamic.json.gz) · [Contact sheet mode diagnostics](modeDiagnostics.json) · [Photograph credits](../../../public/samples/credits.html)

## Pixel order and Match

The exact raster reversal preserves the multiset of Canvas RGBA bytes. The legacy sampler drew from contiguous row-order strata, so reversing a raster changed which pixels were sampled. Sorting those old samples after selection still gave a median reversal score of 98.02. Removing the sampling stage while retaining raster order still gave 95.89. The first seeded center changed in all 27 of those full-raster pairs because weighted selection traverses points in their supplied order. This feeds different centers into assignment and Lloyd updates. Canonicalizing the full input before clustering restored 100 in the same experiment. With the same centers, there were zero nearest-center assignment changes. A single centroid update differed by at most 8.4 × 10⁻¹³ Lab units. Reversing the final swatch array alone scored 100 to floating-point precision, and legacy scalar metric order effects were below 2 × 10⁻¹³.

Production now aggregates exact integer alpha mass by encoded sRGB color and traverses the resulting histogram in canonical order. All histogram entries contribute to scalar metrics. For palettes above 2,048 distinct colors, the algorithm samples equal alpha-mass strata at their midpoints. Canonical input determines sampling, K-means++ traversal, assignment and accumulation order, convergence, and tie ordering. Version 2 analyses regenerate from original files with the regular sRGB Canvas path. The database schema, IDs, photos, preview blobs, order, locks, name, and preferences are preserved.

| Controlled Match condition | Baseline median | Revised median |
| --- | ---: | ---: |
| Identical pixels | 100.00 | 100.00 |
| Exact raster reversal | 95.14 | 100.00 |
| Brighter +8 / +32 | 93.81 / 81.18 | 93.58 / 81.61 |
| Warmer +8 / +32 | 91.07 / 72.21 | 91.30 / 72.55 |
| Grayscale | 73.76 | 73.87 |
| Highest color-similarity distinct photo | 77.34 | 80.10 |

Both builds scored stronger edits below weaker edits in all 216 paired tests. For one-weight perturbations of ±1, ±5 and ±10 points, the leading candidate changed in 4, 75 and 146 of 1,440 baseline comparisons per magnitude. The revised counts were 2, 59 and 139 respectively. Maximum movement at ±1 went from four to five places. The distinct-photo neighbor set is selected independently under each analysis and can change. High scores can arise from similar colors and tones across different subjects.

When reversal preceded an additional Canvas resize to 71% of both axes, the two processing orders produced different sampled bytes. Median revised Match was 98.56 on that probe. Crop, interpolation, decoding, and color management can genuinely change sampled colors. Match describes the color and tone distribution, which omits position and subject matter.

[Stage probes](pixelStages.json) · [Transformation rows](transformations.json.gz) · [Ranking perturbations](rankingStability.json.gz)

## Studio responsiveness

The historical Phase 5C medians were 17.6 ms for isolated 24-photo Balanced optimization and 207 ms for the 24-photo Studio workflow. Those workloads differ. The new comparison uses the same 3,000 × 2,000 JPEG gradient fixture and Studio driver on both static builds. It alternates build order, starts a fresh Chromium context for each size, and reports medians and min–max ranges over five measured runs per build after one warm-up pair. The Studio workflow uses the default Cohesive mode. Timings are descriptive and include host scheduling variation.

| Stage | 6 photos baseline → revised, ms | 24 photos baseline → revised, ms |
| --- | ---: | ---: |
| Driver click through proposal available | 156 [111–203] → 95 [92–238] | 195 [170–466] → 181 [172–290] |
| In-page click through proposal DOM commit | 81.8 [64.2–107.6] → 42.6 [41.3–115.3] | 118.5 [108.9–303.3] → 102.3 [93.2–143.9] |
| In-page click through second animation frame | 94.6 [92.6–133.2] → 60.9 [46.4–136.6] | 137.5 [119.6–362.7] → 112.1 [100.2–243.5] |
| Worker round trip | 57 → 25 | 91 → 83 |
| Reported worker computation | 30.3 → 24.0 | 70.1 → 78.9 |
| Worker overhead beyond computation | 24.9 → 1.7 | 21.1 → 3.1 |
| Worker result through proposal DOM commit | 21.3 → 19.1 | 26.4 → 20.1 |

The worker now starts when Compose can optimize and is reused after a completed proposal. In the 24-photo profile it had been alive for a median 118 ms before dispatch, compared with 0.1 ms previously. Startup, messaging, and scheduling share the worker-overhead interval. Synchronous `postMessage` took a median 0.4 ms or less in both builds. The scoring loop caches pair penalties and skips constructing component scores for trial swaps. The hybrid still took more compute time in the repeated 24-photo synthetic Studio fixture. Its worker overhead was lower, and the median click-to-commit and second-frame times improved with overlapping ranges.

At commit, all 12 or 48 comparison images were already loaded, and no explicit image decode or IndexedDB write occurred between click and commit. Implicit raster decoding and browser compositing were outside the measured decode calls. The result-to-commit interval includes React reconciliation, DOM work, and scheduling. The driver metric also includes Playwright actionability and polling. The proposal stays in session state until accepted. These findings supported preloading the worker and caching pair penalties. They did not establish a reason to rewrite rendering, image loading, or persistence.

At 24 photos, reference upload took 3,215 → 3,183 ms, Analyze click to completion took 1,552 → 1,039 ms, candidate upload to scores took 3,074 → 3,065 ms, and reload to Compose controls took 337 → 377 ms. Slider latency stayed near one frame. The largest files and browser configurations beyond the measured fixtures may behave differently.

[Before-and-after Studio measurements](interactions.json)

## Analysis runtime

In one Chromium session, both kernels processed the same sampled rasters, with order alternating by trial. The measurements exclude original decode, Canvas readback, and worker messaging. There were five warm-ups and 30 measured iterations per source and size. The synthetic controls have few distinct RGB colors, so histogram aggregation reduces the number of Lab conversions and clustering inputs substantially. The runtime benefit does not generalize to many-color photographs.

| Workload | Baseline median, ms | Revised median, ms |
| --- | ---: | ---: |
| 6 synthetic rasters | 39.65 | 2.30 |
| 24 synthetic rasters | 275.65 | 10.40 |
| 6 licensed photos | 72.90 | 66.55 |
| 24 licensed photos | 213.65 | 228.40 |

[Analysis runtime samples](performance.json)

## Usability and freeze verification

Color Map defaults to its shared fixed scale and can zoom to the visible cluster centers. The selected scale is named alongside the plot. Zoom respects thumbnail filtering, and focus, arrow navigation, and the native color list continue to reach each dot. The plot caption explains the relationship between position and lightness. Light & tone uses plain-language definitions alongside the technical details. Collection exposes the sample disclosure before the contact sheet, with one description per sample and a replacement confirmation.

The focused Chromium review used normal browser zoom at 1440 × 900 and 390 × 844, with touch emulation at phone width. It checked sample discovery with six existing photographs, cancellation, thumbnail filtering at the zoomed scale, and keyboard selection. The review found the sample disclosure within the first viewport and no document-level horizontal overflow at either size.

Verification passed 45 Node tests, seven Chromium integration tests, ESLint, standalone TypeScript checking, and the webpack production static export. The Chromium suite exercised widths from 320 to 1440 CSS pixels, local restoration across reload and browser restart, error recovery, locks, keyboard moves, cancel and stale proposals, acceptance, undo and reset, and PNG export from original images. The cache migration test replaced stored version 1 samples with transparent bytes, reloaded the workspace, and checked that all eight photos were reanalyzed from the saved originals and persisted at version 2. Browser verification used Chromium. Safari, Firefox, and real phone hardware remain outside this run.

Studio continues to operate on local files and browser storage. Both workers are bundled in the static export, which keeps the existing Vercel deployment model.

## Reproduce

Use Node.js 22+, Chromium, Playwright Core, and esbuild as in the [Phase 5C setup](../README.md#reproduce). Build and serve `99387c4` at port 4174 from a separate worktree and the refined export at port 4173. Set `PLAYWRIGHT_MODULE`, `ESBUILD_MODULE`, and `CHROMIUM_PATH` as in that setup. Set `CHROMATIC_BASELINE_SOURCE` to the baseline worktree’s absolute path.

```sh
node scripts/refinement/composition.mjs
DYNAMIC_FOLLOWUP=1 SEED_COUNT=10 \
  COMPOSITION_RESULTS=docs/evaluation/refinement/dynamic.json.gz node scripts/refinement/composition.mjs
node scripts/refinement/browser.mjs
node scripts/refinement/responsiveness.mjs
node scripts/refinement/interactions.mjs
```

Write browser results elsewhere with `EVALUATION_DIR` and search results with `COMPOSITION_RESULTS`. The first strategy experiment timed the common scorer before the final pair-penalty cache. The current script uses the equivalent cached formulas and can produce different runtimes. Avoid other workloads during comparison runs. [Environment](environment.json)
