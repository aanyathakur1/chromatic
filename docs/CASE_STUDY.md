# Chromatic — The mathematics of taste.

[Live application](https://chromatic-three.vercel.app/) · [Project README](../README.md)

## Motivation

How can mathematical representations help us understand, compare, and compose visual aesthetics, and where do those representations fall short?

Visual taste depends on the viewer, the purpose of an image, and what surrounds it. The same palette can support a very different reading in a documentary series and a campaign mood board. Color, light, and contrast are a useful starting point because they can be measured consistently within a given image pipeline and inspected against the original photographs. Chromatic gives photographers, designers, visual artists, creative directors, and curators a way to ask more specific questions about their own references.

A static Next.js application serves the landing page and React Studio. Canvas decodes, samples, and exports locally. The analysis worker receives transferable RGBA samples, and the composition worker searches layouts using cached profiles. Studio owns photo order, locks, preferences, and the review step for proposals. IndexedDB stores originals, previews, analysis records, and the workspace manifest on the current origin. [Architecture and storage specification](../PROJECT.md#stack-and-architecture)

![Browser-local architecture with static hosting, Studio, Canvas, two workers, IndexedDB, and exported PNGs](assets/browser-architecture.svg)

## Representing photographs mathematically

![Image analysis from sRGB Canvas sampling through an alpha-weighted histogram, Lab, palettes, and a collection profile](assets/image-analysis-pipeline.svg)

The browser applies image orientation during decode and draws the whole photo to an sRGB Canvas. The long edge is capped at 128 pixels without upscaling. Fully transparent pixels are skipped. Identical encoded RGB values are combined by summing alpha bytes, and the packed RGB keys are sorted in ascending order. If total alpha is zero the analysis fails for that photo. [Browser sampling](../src/browser/photo-preview.ts) · [Analysis implementation](../src/domain/analysis.ts)

Each encoded byte is divided by 255. The inverse sRGB transfer curve maps normalized channel `c` to `c/12.92` for `c ≤ 0.04045`, and to `((c + 0.055)/1.055)^2.4` otherwise. The implementation multiplies linear RGB by the sRGB-to-XYZ matrix and divides XYZ by the D65 white `[0.95047, 1, 1.08883]`. For each normalized coordinate it applies `f(t) = ∛t` above `δ³` and `t/(3δ²) + 4/29` otherwise, where `δ = 6/29`. With transformed coordinates `x, y, z`, Lab is `[min(100, 116y − 16), 500(x − y), 200(y − z)]`. The color distance is ΔE76, the Euclidean distance between Lab coordinates. It approximates perceptual distance, with uniformity varying across color regions. [Conversion coefficients and distance](../src/domain/color.ts)

Let `wᵢ` be each histogram entry’s alpha mass and `W = Σwᵢ`. The full histogram supplies the scalar metrics.

| Measurement | Implemented formula |
| --- | --- |
| Brightness | `Σ(wᵢ Lᵢ*) / (100W)` |
| Saturation | `Σ(wᵢ sᵢ) / W`, with `sᵢ = (max RGB − min RGB) / max RGB` on encoded bytes and zero for black |
| Contrast | `(P90(L*) − P10(L*)) / 100`, with each percentile taken at the first lightness whose cumulative alpha reaches the threshold |
| Warmth | `Σ(wᵢ bᵢ*) / W`, in raw Lab units from blue (negative) toward yellow (positive) |

The palette uses every color when there are at most 2,048 histogram entries. Above that, it takes 2,048 cumulative-alpha stratum midpoints and counts repeat selections. Weighted K-means++ uses seed 42, choosing the first center by weight and subsequent centers by weight times squared nearest-center distance. Up to five centers receive up to 12 Lloyd iterations with weighted centroid updates, early stopping when assignments stabilize, and empty-cluster reseeding at the largest weighted residual when available. A final assignment produces weighted centroids and shares of assigned mass, sorted by coverage. Display swatches convert Lab back to sRGB with gamut clipping and byte rounding. [Palette implementation](../src/domain/palette.ts)

For `N` successfully analyzed photos, each contributes palette centers with weights `coverage/N`. Reclustering produces the collection palette. Metric means use `Σxᵢ/N`, and deviations use the population formula `√(Σ(xᵢ − μ)²/N)`. The Color Map projects individual photo centers onto a*/b*, with dot area proportional to collection weight. The omitted lightness dimension can cause overlapping points. [Collection mathematics](../PROJECT.md#2-per-photo-palette-and-collection-identity)

## Aesthetic matching

![Match compares a candidate and collection profile using two palette distances and four scalar distances before applying weights](assets/aesthetic-matching-pipeline.svg)

Match compares a candidate to the aggregated reference palette and metric means. Normalize both palettes to unit mass, with shares `pᵢ` and `qⱼ`.

1. **Color similarity** uses `½[Σpᵢ minⱼ ΔE76(Aᵢ,Bⱼ) + Σqⱼ minᵢ ΔE76(Bⱼ,Aᵢ)]`, with full-penalty scale 60 ΔE76.
2. **Color distribution** averages one-dimensional Wasserstein-1 costs across 13 fixed unit directions in Lab. These are the three axes, six face diagonals, and four body diagonals. The cost per direction is the integral of the absolute difference of cumulative coverage over the sorted projection. Its full-penalty scale is 30 Lab units.
3. **Brightness, saturation, contrast, and warmth** each use `|candidate − reference mean|`. Their scales are `max(floor, 2 × population SD)`, with floors 0.35, 0.45, 0.35, and 60, respectively.

Each distance yields `100 × (1 − clamp(distance/scale, 0, 1))`. The final score is the weighted mean after normalizing the six weights. Presets in component order are Balanced (40/20/10/10/10/10), Color first (50/30/5/5/5/5), Light & mood (10/10/30/10/30/10), and Vibrancy (20/10/10/45/10/5). Slider changes select Custom. All-zero weights fall back to Balanced. [Match implementation](../src/domain/matching.ts) · [Presets](../src/domain/studio-preferences.ts)

A Match score describes proximity to a particular reference and weighting. Broad collections can loosen scalar tolerances, and a collection mean can sit between distinct styles. Photos with very different subjects can fit the same palette and tone.

## Composition as an optimization problem

![Independent greedy and seeded annealing searches from one starting order feed the best-scoring proposal into Compare](assets/hybrid-composition-optimization.svg)

With `n` distinct photos and `k` locked slots, a fixed three-column grid has `(n − k)!` feasible orders. Six unlocked photos give 720 orders and 24 give roughly 6.2 × 10²³. Every trial swap preserves membership and leaves locks in place.

Compute a symmetric profile distance `D` for each pair using the six Match distances with fixed scales and Balanced matching weights. Compose minimizes three spatial losses.

- **Transitions.** Take the mean of `(D − t)² / max(t, 1 − t)²` over occupied cells that share a side. Diagonals and row wraps are excluded.
- **Balance.** For rows and columns separately, sum each group’s size times its squared deviation from the sheet mean across five features. These are brightness, saturation, contrast, and the two coverage-weighted Lab chromatic centroid axes mapped with `clamp((x + 128)/256, 0, 1)`. Multiply each axis loss by `4/(5n)` and average both axis losses.
- **Clustering.** Average `max(0, 1 − D/0.25)²` over occupied pairs at Manhattan distance one or two.

Each component score is `100 × (1 − loss)`. Cohesive uses target 0 and weights 80/15/5. Balanced uses target 0.40 and weights 25/60/15. Dynamic uses weights 65/25/10 and a collection-relative target. It picks index `floor(0.90 × (m − 1))` from the sorted `m` unique photograph-pair distances and caps the result at 0.75. A collection with no pairs uses target zero. Scores can be interpreted within the same collection and objective. [Composition implementation](../src/domain/composition.ts)

Greedy search repeatedly tests every unlocked swap and takes the best improvement above 10⁻¹⁰ score points. Simulated annealing independently starts from the original order and proposes up to 5,000 seeded random unlocked swaps. Temperature falls geometrically from 0.02 to 0.0002. A downhill move is accepted with probability `exp(Δ/T)`, where `Δ` is the score change divided by 100. The worker precomputes pair distances and penalties, then reuses them for each swap. It retains the highest score across the original and both searches. The comparison workspace lets the user review the proposal before applying it. Phase 5C showed that greedy and annealing each won some larger-grid comparisons. Phase 5D tested the trade-off directly, including greedy warm starts that could fall below annealing. The independent hybrid retained the better result from both searches. [Phase 5C evaluation](evaluation/README.md) · [Phase 5D composition](evaluation/refinement/README.md#composition)

## Generative Visual Fingerprint

![Canonical profiles and Lab residuals determine coverage quotas, seeded particle volumes, and Canvas artwork and poster exports](assets/visual-fingerprint-pipeline.svg)

The generator sorts measurement records canonically before collection clustering. Largest-remainder allocation converts collection coverage into exactly 24,000 particles. Each group uses its collection swatch’s fitted sRGB color. The weighted collection centroid anchors Lab group positions. Per-photo swatches are assigned to the nearest group by ΔE76 and contribute local mass proportional to their within-photo coverage.

The generator forms a weighted second moment `M` of each group’s residual vectors about its collection center. A Cholesky factor of `1.4M + f²I` shapes the local particle volume, with floor `f = (6 + 6 × mean contrast + 8 × brightness SD + 0.08 × warmth SD) × (0.85 + 0.35 × ∛coverage)`. Seeded placement draws local sources by coverage. It adds 1.22 times the source’s residual vector and a covariance-shaped field scaled by 0.68, with low-order cross terms warping the field. The shell branch is chosen with probability 0.34. Other samples fill the volume. A fixed oblique camera, shear, perspective, and depth-dependent rendering shape the Canvas plate shared by preview and PNG export. [Geometry mapping and model comparisons](phase-5b-geometry/README.md#production-mapping) · [Generator](../src/domain/fingerprint.ts)

The geometry study compared alternatives such as ribbons, weighted clusters, and covariance-driven volumes in color and monochrome. Projected measurements helped describe structure, while the choice of model also relied on visual review. The result is a deterministic artwork of a reduced collection profile. Different photographs or people can yield indistinguishable profiles, and the artistic transforms change how distances appear on the plate.

## Experimental evaluation

**Composition.** Phase 5C crossed two data sources, four collection families, five sizes from 6 to 24, and three modes. It used a fixed initial order per fixture, a random shuffle baseline, greedy search, and 30 seeded annealing runs per fixture and mode. Exhaustive search evaluated all 720 orders per unlocked six-photo condition. The annealer reached the exact optimum in **720 of 720 trials** across eight six-photo fixtures, three modes, and 30 seeds. This count describes successful runs across 24 conditions. [Phase 5C design](evaluation/README.md#methods) · [Raw composition trials](evaluation/compose.json.gz)

**Match.** Twenty-seven licensed photos served as single-photo references. Controls included identical pixels, exact raster reversal, grayscale, and weak and strong edits in both directions for brightness, saturation, warmth, and contrast. Ranking experiments also changed individual weights and compared presets. In Phase 5D, both builds scored the stronger edit lower in **216 of 216 pairs each**, covering eight edit directions per photo. This tests response to controlled edits. [Raw transformation trials](evaluation/refinement/transformations.json.gz) · [Ranking perturbations](evaluation/refinement/rankingStability.json.gz)

**Fingerprint.** All **210 of 210** combined rename and shuffle checks reproduced the baseline model hash across seven fixtures and 30 seeds per fixture. The six-photo homogeneous and diverse synthetic controls had central 90% spans of about 78 × 69 and 613 × 284 logical plate pixels, respectively. These projected measurements describe how the artwork changed for those two fixtures. Reproducing a hash demonstrates determinism for the tested measurement records. [Raw fingerprint records](evaluation/fingerprints.json) · [Geometry measurements](phase-5b-geometry/measurements.json)

**Performance.** Chromium profiling timed isolated computation and complete Studio interactions separately. In Phase 5D, five measured fresh-context runs per build and size followed a warm-up pair. For the 24-photo Cohesive synthetic JPEG workload, click-to-proposal DOM commit moved from a median of **118.5 ms** (108.9–303.3) to **102.3 ms** (93.2–143.9). The ranges overlap. The same fixture’s median reported worker computation rose from 70.1 to 78.9 ms. These measurements include browser and host scheduling where relevant. [Raw before-and-after timings](evaluation/refinement/interactions.json) · [Environment](evaluation/refinement/environment.json)

## Evidence-based refinement

**Search strategy.** Phase 5D compared methods under the same baseline objectives, adding a condition with the first and last slots locked. Across 40 fixtures, three modes, two lock conditions, and 30 seeds, the independent hybrid scored higher than annealing in **1,516 of 7,200** paired trials and tied **5,684** within 10⁻⁹ points. Both strategies reached **720 of 720** exact unlocked six-photo optima in the Phase 5D comparison. Greedy warm starts sometimes improved results further but also lost to the independently initialized annealer. Median strategy timings were 11.55 ms for annealing and 12.34 ms for the hybrid in those trials. [Raw strategy trials](evaluation/refinement/composition.json.gz)

**Dynamic target.** The fixed target of 0.75 was often far from the transitions available in licensed collections. In the follow-up, each target was tested on 200 licensed and 200 synthetic layouts. For the licensed layouts, the capped 90th percentile moved median composite neighbor distance from 0.417 to 0.406 and median edge RMSE to each row’s own target from 0.346 to 0.084. Relative Dynamic exceeded paired Balanced in 124 of 200 licensed layouts, versus 180 with fixed Dynamic. The decision favored a more attainable target while retaining much of the typical transition distance. These quantities describe transitions and target error. [Raw Dynamic trials](evaluation/refinement/dynamic.json.gz)

**Raster order.** The earlier sampler used input raster order, and seeded center selection also depended on traversal order. Sorting after sampling could leave different colors in the input. Full histogram canonicalization before sampling addressed both effects. Across 27 exact reversals of sampled rasters, median Match moved from **95.14 to 100**, and all 27 revised comparisons scored 100. Resampling after rearranging pixels can change sampled colors. The revised analysis cache regenerates from saved originals. [Stage probes](evaluation/refinement/pixelStages.json) · [Raw transformation scores](evaluation/refinement/transformations.json.gz)

## Limitations and future research

- A viewer’s preferences and the purpose of a sequence shape aesthetic judgments. A human study could compare blind pairwise preferences, agreement, and perceived usefulness for specific curation tasks. The existing evaluations did not collect those judgments.
- Subject, narrative, and spatial composition are absent from the descriptors. Downsampling can remove fine detail and small accents. Histogram and palette reduction further compress position and color, and clipped display swatches can shift from their Lab centers.
- A high similarity can join unrelated scenes. A single reference summary can obscure distinct styles, and a heuristic arrangement score captures only the selected transitions, balance, and spacing. Grid crops are applied for display and export while scoring uses full-photo profiles.
- Synthetic controls and bundled photos cover specific families, repeated profiles, and overlapping sources across sizes. Seeded trials test search variability within those fixtures. Wider datasets and human review would address different questions.
- Chromium benchmarks describe particular versions, workloads, and hardware. Real mobile hardware, Safari, and Firefox need broader verification. Browser decode, interpolation, orientation, and color management may change the input profile.

## Studio gallery

Captured from the production static export at normal zoom in Chromium. The Studio captures use the bundled Afterglow collection. Some screenshots frame an individual workspace section. The poster is the PNG generated by Studio’s **Export poster** action. [Photography credits and licenses](../public/samples/credits.html)

| View | Asset |
| --- | --- |
| Landing | [Wordmark, tagline, and Studio entry](assets/landing-page.png) |
| Collection | [Six-photo Afterglow contact sheet](assets/collection-afterglow.png) |
| Analysis | [Proportional palette, Light & tone, and Color Map](assets/analysis-color-map.png) |
| Aesthetic Match | [Ranked candidates and preference weights](assets/aesthetic-match.png) |
| Compose | [Original and optimized contact sheets](assets/compose-comparison.png) |
| Visual Fingerprint | [Artwork in Studio](assets/visual-fingerprint.png) · [Exported Afterglow poster](assets/visual-fingerprint-poster.png) |

## Reproduction

The reports include raw records, fixture definitions, seeds, baseline revisions, and commands for separate output directories. Use historical source revisions for comparisons with the recorded algorithms. [Phase 5C](evaluation/README.md#reproduce) · [Phase 5D](evaluation/refinement/README.md#reproduce) · [Geometry study](phase-5b-geometry/README.md#reproduce-the-contact-sheets)

For Phase 5D, run the browser and search entry points with separate output paths. Allow several minutes for the full seeded search and repeated browser profiling. With the baseline export at port 4174, the revised export at port 4173, and the browser tooling variables set as documented, run from the revised repository root.

```sh
export CHROMATIC_BASELINE_SOURCE=/absolute/path/to/baseline-checkout
export EVALUATION_DIR=/tmp/chromatic-phase-5d
mkdir -p "$EVALUATION_DIR"

COMPOSITION_RESULTS="$EVALUATION_DIR/composition.json.gz" node scripts/refinement/composition.mjs
DYNAMIC_FOLLOWUP=1 SEED_COUNT=10 COMPOSITION_RESULTS="$EVALUATION_DIR/dynamic.json.gz" \
  node scripts/refinement/composition.mjs
node scripts/refinement/browser.mjs
node scripts/refinement/responsiveness.mjs
node scripts/refinement/interactions.mjs
```
