# Phase 5C · Scientific evaluation and computational benchmarking

Chromatic · November 29, 2026 · Production algorithms at `833dce6`

## Research questions

- How much does the shipped annealer improve its objective over the input order, uniform random arrangements, and a greedy swap search? How close does it get to an exact solution on small grids?
- Do the composition modes measurably change neighbor color distance, balance, spacing, and which photographs sit beside one another?
- How does Match respond to controlled pixel edits and changes in user weights?
- How stable is the Phase 5B.2 fingerprint under reordering, and how does its projected structure respond to changed palette inputs?
- Which computational stages and Studio interactions take the most time on the measured browser and workloads?

## Methods

**Composition.** The 40 conditions cross two sources, four collection families, and five sizes (6, 9, 12, 18, 24). Each condition has a single fixed starting order shared by the three modes. Synthetic photos use seeded two-band RGB rasters with tonal texture. Homogeneous profiles vary a narrow warm range, diverse profiles draw from eight saturated hues, monochromatic profiles vary gray tone, and mixed profiles alternate narrow warm colors with saturated colors. Licensed samples come from the [bundled photography and credits](../../public/samples/credits.html). The homogeneous fixture uses the nine Blue Hour files, repeating profiles cyclically beyond nine. The diverse fixture selects a farthest-first subset by weighted Lab centroid and restores sample-manifest order. The grayscale fixture converts the manifest sequence to gray. Mixed fixtures interleave one Blue Hour image with two farthest-first accents from the other groups. Exact IDs, order, and cached profiles are in the raw composition results. These families are controlled examples, with one collection per cell and overlapping images across sizes.

All algorithms use `createCompositionObjective` with the selected mode's shipped weights. Original evaluates the fixed input order. Random evaluates one Fisher–Yates shuffle per seed. Greedy starts from the input order, scans all single swaps, takes the best improvement, and repeats to a local optimum. Ties retain the first pair in lexicographic slot order within a 10⁻¹⁰-point threshold. Annealing uses the production solver, the fixed start, no locked slots, its 5,000-swap budget, and the same seed list as Random. Each stochastic algorithm gets 30 seeds, including production seed 42. Greedy and Original are deterministic and each contributes one result per cell. Exact search enumerates all 720 slot permutations per six-photo cell and mode, including symmetries and repeated profiles. The reported gap is best feasible score minus measured score, in points. Timing for each baseline includes one measured objective setup plus the algorithm's search or evaluation. Annealing measures its own setup and run. Exact setup and timing are shared per cell and mode.

**Mode diagnostics.** Adjacent cells share a side. Report average ΔE76 between coverage-weighted photo centroids and the production composite transition distance. Row and column balance are the two production terms before averaging. Similar pairs have composite distance below 0.25. Measure their mean Manhattan separation in grid slots. Compare same-seed layouts using the fraction of occupied slots whose photo index changes and one minus Jaccard similarity of unordered adjacent-photo pairs. This edge measure absorbs reflections that preserve every adjacency. Indexed copies count separately. Scores and gains compare algorithms within a mode, while distances, component diagnostics, and layouts compare across modes.

**Match and weights.** Each of 27 source photographs serves as a single-photo reference with identical pixels, two intensities in both directions for brightness, saturation, warm/cool shifts and contrast, grayscale, and a raster reversal. Transform the sampled 8-bit sRGB data, retaining alpha and clamping channels. Saturation moves channels toward or away from their luma. Contrast scales the channels around 128. Warm and cool edits add to red and subtract from blue or vice versa. Raster reversal changes pixel positions and preserves the exact color distribution, while production stratified palette sampling can select different pixels. The unrelated comparison selects the distinct bundled image with highest color component score for each reference. Similar content and perceptual ratings were not annotated.

The ranking experiment uses 27 single-photo references with edited variants and other licensed photographs, plus three six-photo sample references with candidates from the other two groups. Exact copies and raster reversals are excluded from ranking to expose competition among candidates. Evaluate all four production presets and perturb one raw weight at a time by ±1, ±5, and ±10 points, flooring at zero and applying production normalization. Record ordered scores, changes to the first candidate and maximum absolute rank movement, and Kendall τ-b across presets using scores rounded to nine decimal places. Production sorting retains candidate order for exact numerical ties. The winner measure uses the first returned item.

**Fingerprint.** Continue the [Phase 5B.2 geometry study](../phase-5b-geometry/README.md) with its three named six-photo samples and four six-photo synthetic collections. Compute a SHA-256 digest of the canonical profile, substrate, group colors, and particle coordinates and sizes. Recompute independently and jointly vary ordering and filename wrappers over 30 seeded shuffles per collection. Filenames are omitted at the same generator boundary used by Studio. Change one synthetic photo by +4, +16, or +40 RGB levels using the warm edit. Measure central 90% spans, unweighted projected particle covariance, coverage-weighted covariance of collection Lab centroids, and Jensen–Shannon divergence of particle-center counts in 20 × 20 px cells from the original. Occupied cells have at least five particle centers. Geometry is measured after the artwork's centering, perspective, and fitting.

**Timing.** In headless Chromium, run five warm-ups and 30 recorded iterations per size for sampled RGBA analysis, cached-photo comparison and candidate ranking, Balanced optimization, fingerprint generation, and Canvas 2D command submission at 1,200 × 520. Each stage uses production functions bundled into a local browser harness. Image analysis excludes original decode and worker transfer. Matching excludes the reference profile build. Canvas submission excludes forced raster completion, display compositing, and PNG encoding. Repeat the existing exported Studio profiling workflow six times for 6 and 24 photos per set, retaining one warm-up pair separately. Each pair uses new contexts and synthetic 3,000 × 2,000 JPEGs, with no prior workspace. Interaction timestamps use the existing Playwright/DOM or frame-based probes. Driver-bound measurements include scheduling and automation overhead. Raw browser and host specifications are recorded in [environment.json](environment.json).

Statistics are descriptive. SD is the sample standard deviation, and quantiles use linear interpolation. Seed spread describes search variation on a fixed fixture. It does not estimate uncertainty across photographers or collections.

## Results and interpretation

### Composition optimization and modes

The table pools conditions for each mode. Gains are points over the fixed original order. The bracketed range is the annealing 5th–95th percentile across collections and seeds. Original's gain is zero by definition.

| Mode | Random median gain | Greedy median gain | Annealing median gain [P05–P95] | Annealing vs. greedy wins / ties / losses |
| --- | ---: | ---: | ---: | ---: |
| Cohesive | −0.12 | +1.88 | +2.41 [0.05–25.51] | 538 / 341 / 321 |
| Balanced | −0.02 | +1.61 | +1.60 [0.45–5.92] | 682 / 214 / 304 |
| Dynamic | +0.15 | +5.99 | +6.64 [0.22–15.63] | 653 / 267 / 280 |

Annealing reached the exact six-photo optimum in all 720 runs, within 10⁻⁹ points. Greedy reached it in 18 of 24 six-photo cells and modes. Larger grids have no exact reference. Median paired annealing gains over greedy were 0.00, 0.015, and 0.022 points for Cohesive, Balanced, and Dynamic, respectively. Median greedy runtime spanned 1.55–1.95 ms by mode and annealing spanned 8.75–8.90 ms. The median within-condition score range across annealing seeds was 0.13–0.25 points, with a 4.05-point worst case for Cohesive. Licensed and synthetic median gains differed by mode. For Dynamic they were 7.97 and 1.17 points, respectively. The production solver retains the original as a feasible incumbent, which guarantees non-decreasing objective score. Greedy is a separate feasible contender and can score higher.

![Objective gains by algorithm and size](composition.svg)

Lines show medians across conditions at each size. The cobalt band marks the annealing 5th–95th percentiles.

| Annealed layout diagnostic, pooled median | Cohesive | Balanced | Dynamic |
| --- | ---: | ---: | ---: |
| Adjacent centroid ΔE76 | 13.78 | 25.05 | 30.72 |
| Adjacent composite distance, 0–1 | 0.233 | 0.359 | 0.416 |
| Row balance score | 98.68 | 99.68 | 99.69 |
| Column balance score | 99.51 | 99.82 | 99.80 |
| Mean separation of similar pairs, slots | 1.84 | 3.00 | 3.00 |
| Clustering component score | 83.42 | 93.94 | 91.23 |

Across paired layouts from the same start and seed, median slot change was 92–94%. Median edge change was 90% for Cohesive/Balanced, 95% for Cohesive/Dynamic, and 80% for Balanced/Dynamic. Within the same mode, comparing other seeds with seed 42 gives a median of condition-level median edge changes of 60–67%. Many feasible layouts have similar scores. The clearer mode distinction is in adjacency distance and clustering.

The reported experience with Cohesive is consistent with the objective's direct preference for gentle transitions. Similar photos end up closer, at a clustering cost. Balanced modestly improves row and column balance relative to original, on scales that already cluster near 100. Dynamic generated higher production neighbor distance than Balanced on 539 of 600 paired licensed runs, and higher centroid ΔE76 on 497. Licensed Dynamic runs had a mean neighbor distance between 0.206 and 0.608, below its 0.75 target in every run. A squared target also penalizes edges that overshoot 0.75. The fixed target can therefore be hard to interpret across collections with very different distance ranges. These results describe the objective and offer hypotheses for the user's experience. The study did not collect preference ratings or test crop and subject placement.

### Match response and weight sensitivity

Identical copies scored 100 within floating-point precision. For all 27 references, the stronger edit received a lower score than the weaker edit in each of the eight directional tests. Median scores ran from 93.81 for +8 brightness to 81.18 for +32, and from 91.07 for a +8 warm shift to 72.21 for +32. Grayscale scored a median 73.76. The reverse raster scored a median 95.14 [92.81–99.07], even though its exact pixel histogram is preserved. The bounded palette sample depends on raster order, and both palette components inherit that sensitivity. Conversely, the strong numerical match for such a rearranged image does little to describe its spatial organization.

The distinct-photo palette neighbors scored a median 77.34. A frozen Hudson scene and fort walls in Puerto Rico reached 85.80, above the pooled medians for strong brightness, temperature, and contrast edits. Color and tonal resemblance can yield a high score across different subject matter.

![Match scores by transformation](match.svg)

Dots show medians and bars span the 5th–95th percentiles.

| Preset pair | Median Kendall τ-b | Different first candidate, out of 30 |
| --- | ---: | ---: |
| Balanced / Color first | 0.922 | 6 |
| Balanced / Light & mood | 0.790 | 20 |
| Balanced / Vibrancy | 0.701 | 15 |
| Color first / Light & mood | 0.709 | 23 |
| Color first / Vibrancy | 0.657 | 20 |
| Light & mood / Vibrancy | 0.616 | 24 |

A ±1-point change in one raw weight changed the first candidate in 4 of 1,440 tests. All four leaders had a margin below 0.063 score points. With Vibrancy on Frozen Hudson, adding one brightness point replaced the slightly brighter variant with the slightly warmer one. The former led by 0.045 points before the edit. Even at ±1, a candidate elsewhere in the list moved as many as four positions. At ±5 and ±10, the first candidate changed in 75 and 146 of 1,440 tests, and maximum rank movements were 10 and 14 places. Saturation produced the most top changes across the perturbation grid (61 of 720), followed by brightness (51 of 720). The counts depend on the candidate pool and included slider steps. A near tie can change the winner when the underlying scores move very little.

![Rank correlations and top-candidate sensitivity](sensitivity.svg)

Correlation dots are medians and bars span the 5th–95th percentiles of the 30 scenarios.

### Fingerprint geometry

All 210 seeded filename and order checks matched the recomputed fingerprint hashes in the measured environment. Canonicalizing the same set of numeric analyses makes order irrelevant in this implementation. Filenames never enter the model. These properties operate on equal cached analyses and do not imply cross-browser equality after decode or uniqueness across collections.

At six photos, the homogeneous control occupied 37 cells with a central span of 78 × 69 px. The diverse control occupied 483 cells and spanned 613 × 284 px. Its horizontal particle variance was 47,516 px² compared with 578 px² for the homogeneous control. The monochromatic control spanned 90 × 183 px because its shades differed in lightness. A +40 warm shift to one homogeneous photo increased its horizontal variance to 9,539 px² and its density divergence to 0.986 bits. The same shift on the diverse fixture gave a divergence of 0.161 bits. Perspective, cluster reassignment, and centering influence the measured geometry. Divergence shows how far the rendered density moved in the plate's coordinate system. It is neither a calibrated input-color distance nor a measurement of personal taste.

![Projected fingerprint spread and sensitivity](fingerprint.svg)

### Computational performance

Median milliseconds with 95th percentile in brackets, 30 measured samples per size.

| Photos per set | RGBA analysis | Candidate matching | Optimization | Fingerprint | Canvas submission |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 6 | 36.15 [41.42] | 0.15 [0.20] | 4.15 [14.69] | 6.20 [12.00] | 13.40 [22.31] |
| 9 | 53.10 [57.32] | 0.20 [0.35] | 5.80 [6.66] | 6.25 [7.38] | 13.30 [21.80] |
| 12 | 70.65 [72.46] | 0.20 [0.30] | 7.80 [8.56] | 6.35 [7.15] | 13.20 [22.26] |
| 18 | 105.30 [110.63] | 0.25 [0.60] | 12.55 [18.22] | 6.45 [7.63] | 13.55 [23.17] |
| 24 | 141.65 [150.14] | 0.30 [0.60] | 17.60 [28.07] | 6.80 [10.27] | 13.60 [23.02] |

![Chromium stage timings](performance.svg)

Studio timings in milliseconds, median [min–max] across five measured pairs.

| Studio workflow | 6 per set | 24 per set |
| --- | ---: | ---: |
| Reference upload to visible count | 897 [873–985] | 3,247 [3,127–3,764] |
| Analyze click to reference count complete | 482 [446–929] | 937 [934–1,515] |
| Candidate upload to all scores visible | 804 [783–1,278] | 2,740 [2,658–3,036] |
| Slider change to frame proxy | 17 [16–17] | 16 [16–17] |
| Optimize click to proposal available | 144 [112–146] | 207 [191–256] |
| Compose worker round trip | 49 [46–51] | 104 [91–108] |
| Reload to Compose controls ready | 210 [190–231] | 325 [285–348] |

Upload and analysis were the longest measured workflows. At 24 references, the click-to-proposal time includes more work than the isolated optimization function. It uses a different fixture and includes the actual worker path, browser scheduling, and rendered controls. The timing differences cannot be assigned to a single cause.

## Limitations and recommended refinements

- Compare production annealing with a hybrid that retains the best of the original, greedy, and annealed orders. Evaluate quality per millisecond at equal evaluation budgets, across more independent collections and with locked slots. The current comparison measures each algorithm under its documented run budget.
- Test a collection-relative contrast target or an attainable contrast range for Dynamic. Review blinded, crop-matched contact sheets and collect coherence, variety, and preference judgments before revising the weights or labels.
- Compare order-independent palette sampling against the current raster sampler on spatial controls, real crops, and decoding variants. Test whether near-tie score cues help people interpret rank changes. Subject matter and image layout fall outside the measured Match features.
- Keep the fingerprint as an artwork. Add independent measurements on other browsers and devices before generalizing render cost or reproducibility. Browser scheduling, rasterization and decode paths can vary, and the timing runs used one headless Chromium host. The 30 seeds in each composition cell vary search trajectories on one fixed input.

## Verification

The 43 Node tests, seven Chromium integration tests, lint, standalone TypeScript check, and webpack production static export passed. The Chromium suite used isolated workspaces against the export. It exercised local data restoration, storage errors, composition editing and migration, and fingerprint exports. A second controlled run reproduced all composition scores and orders, Match rankings and transformation scores, and fingerprint measurements. Regenerating summaries and figures from the same raw data gave byte-identical files.

## Reproduce

From the repository root, use Node 22+, Chromium, Python 3.10+, and Matplotlib 3.10.8. Install Matplotlib with `python3 -m pip install matplotlib==3.10.8` in a Python environment as needed. The following commands use the versions of the JavaScript benchmark dependencies installed for this study. The application package manifest is unchanged.

```sh
npm ci
npm run build
npm install --prefix /tmp/chromatic-browser playwright-core@1.65.1 esbuild@0.28.2
python3 -m http.server 4173 --bind 127.0.0.1 --directory out
```

With the server running, execute these commands in a second terminal. Use `EVALUATION_DIR` to write into a scratch directory, or omit it to regenerate the checked-in data.

```sh
export PLAYWRIGHT_MODULE=/tmp/chromatic-browser/node_modules/playwright-core/index.mjs
export ESBUILD_MODULE=/tmp/chromatic-browser/node_modules/esbuild/lib/main.js
export CHROMIUM_PATH=/usr/bin/chromium
export STUDIO_URL=http://127.0.0.1:4173
export EVALUATION_DIR=/tmp/chromatic-evaluation

node scripts/evaluation/run.mjs
node scripts/evaluation/interactions.mjs
python3 scripts/evaluation/summarize.py "$EVALUATION_DIR"
```

The controlled run can take a few minutes. Use an idle host and run stages sequentially for timing comparisons. Retain the browser version and environment record with any new results.

- [Fixture and seed definitions](../../scripts/evaluation/fixtures.ts), [controlled study](../../scripts/evaluation/study.ts), [Studio profiling wrapper](../../scripts/evaluation/interactions.mjs), [summary and figure script](../../scripts/evaluation/summarize.py)
- [Composition trials and inputs](compose.json.gz), [Match rankings and perturbations](rankings.json.gz), [transformation scores](transformations.json), [fingerprint measurements](fingerprints.json)
- [Stage timings](performance.json), [Studio interaction timings](interactions.json), [derived statistics](summary.json). Use `gzip -dc` to read the two compressed JSON arrays.
