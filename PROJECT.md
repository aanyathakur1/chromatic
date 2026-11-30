# Chromatic

**Status** — Phase 5D refines Compose, Match analysis, and Studio usability ahead of launch preparation.

**Deadline** — Wednesday, December 2, 2026, at 11:59 PM Eastern time.

Chromatic turns visual preferences into measurable controls. A user builds a reference collection, sees its palette and tonal profile, evaluates a candidate photo, and arranges the reference photos in a three-column grid with optional position locks. The product should make clear what changed when the user adjusts a weight or optimizes the grid.

Before Phase 1, the checkout had a README, a Node-oriented `.gitignore` with Next.js exclusions, and one commit (`52851bf`). Phase 1 adds the package manifest, static Next.js shell, local collection workspace, tests, and design system. The sampling, metrics, and palette sections below describe the implemented analysis. Phase 3 adds candidate matching, with separate session limits of 24 references and 24 candidates. Phase 4 adds Compose using the same reference photos and cached analyses.

## Stack and architecture

| Choice | Evaluation |
| --- | --- |
| Next.js App Router | Keep the proposed stack. Use a static landing page and a separate client workspace route. Target static export so the app can be served from Vercel or any static host. Verify the production export early, especially worker loading and asset paths. |
| TypeScript | Use strict types for metrics, photo IDs, grid slots, and worker messages. Keep algorithm modules callable from Node-based tests with typed array fixtures. |
| Tailwind CSS | Use for layout and responsive styling. Define typography, surfaces, spacing, and focus colors in CSS variables. Keep palette swatches data-driven. |
| Canvas 2D and Web Workers | Decode and downsample locally using browser APIs. Transfer the small pixel buffer to the analysis worker for feature extraction. Send cached features to a separate composition worker for optimization. Use ordinary Canvas 2D for readback so worker-side canvas support is optional. |
| Vercel | Suitable for eventual static hosting. A local production demo is sufficient for the MVP deadline. Keep user photos outside the hosting and image optimization pipeline. |

Use Next.js, React, TypeScript, Tailwind, and browser APIs. Reuse scaffold tooling for verification where practical. Do not add a numerical library, external AI API, server database, authentication, or analytics. User files, previews, derived metrics, and settings live in browser memory and persist in origin-scoped IndexedDB. The browser may fetch application assets. Photo bytes, metadata, previews, and computed features must never be sent to a server.

```text
src/
  app/                         Landing and studio routes, layout, global tokens
  components/                  Shared editorial components and landing figure
  features/workspace/          Client UI, reducer, collection/candidate/grid views
  browser/                     File decode and Canvas thumbnail/readback
  domain/
    collection.ts              Ingestion rules and file size display
    color.ts                   sRGB and Lab conversions, squared ΔE76
    analysis.ts                Pixel statistics and equal-photo collection profile
    palette.ts                 Seeded weighted clustering
    matching.ts                Palette distances, tolerance, score and ranking
    composition.ts             Grid objective, greedy swaps, and simulated annealing
    composition-layout.ts      Slot locks, membership reconciliation, undo and reset
  workers/
    analysis.worker.ts         Per-photo analysis of transferred RGBA buffers
    protocol.ts                Typed requests and results keyed by photo ID
    composition.worker.ts      Cancellable optimization from cached Visual DNA
tests/                         Algorithm fixtures and invariants
```

The collection hook owns local files, preview URLs, downsampled sRGB buffers, and cached analysis outcomes keyed by the imported photo IDs. The Canvas adapter draws the original image separately at 128 pixels for analysis and up to 640 pixels for display. Starting analysis sends one transferable RGBA copy at a time to a dedicated worker. Collection changes keep completed results and analyze only newly added photographs. Removing a pending photograph cancels its job and stale results cannot reinsert deleted photos. The Studio shell keeps both photo sets, the shared worker, analysis results, and match controls in memory across the four fragment-addressable views. Collection and candidate imports use the same ingestion hook with separate state. Promotion transfers ownership of a candidate's ID, preview URL, pixel sample, and any cached analysis outcome to the reference collection. Only successful reference analyses feed the collection profile. Reload restores the saved collection and compatible analysis cache. The collection profile clusters at most 120 weighted centroids on the main thread.

Next.js uses webpack for development and production builds. With the current Next.js lockfile, Turbopack emitted the worker URL as raw TypeScript, whereas webpack bundles the worker and its imports into exported JavaScript. Both routes remain static.

Use a photo-first workspace with a dominant three-column contact sheet and a compact inspector for identity, fit, and preferences. Use restrained editorial typography, neutral surfaces, prominent palette swatches, and readable metric labels. Keep the grid at three columns on narrow screens and move the inspector below it. Use labeled buttons and keyboard-operable slot controls. A consistent crop belongs to the grid preview. Analyze the entire photo.

## Local workspace storage

The Studio opens the `chromatic-studio` IndexedDB database during client initialization. The database has a photo store keyed by stable photo ID and a single workspace manifest that holds ordered reference and candidate IDs and preferences. Schema version 2 extends the manifest preferences with a separate Compose order, slot locks, mode, and the Compact view toggle. The additive version upgrade leaves version 1 records in place. Restore defaults absent Compose fields to reference order, unlocked positions, and Cohesive. A legacy saved Large or Compact preference is preserved. A workspace with no saved size starts in the three-column view. Each photo record includes the original file and its metadata, dimensions, a generated preview blob, the downsampled RGBA sample, and a versioned analysis result. Studio reconstructs preview object URLs from the stored blobs and releases those URLs on removal, clearing, or unmount.

A read-write transaction updates changed records, removes deleted records, and commits the manifest together. Promotion edits the two ordered lists without duplicating the underlying photo record. Writes are serialized in each tab. The manifest revision prevents an older tab from overwriting changes saved by another tab. Reload that tab to resume saving with the latest data.

Bump the database schema version for record migrations. Bump the analysis cache version when analysis outputs or worker algorithms change. Restoration retains photographs, previews, IDs, and preferences. For an incompatible analysis, Studio queues the saved original for a fresh 128-pixel sRGB readback and worker analysis. The new sample and versioned result are saved together. Valid cached results can still be restored directly. The IndexedDB schema stays at version 2.

Storage is scoped to the browser profile and origin. Redeployments at the same origin can restore the workspace. Different domains, including Vercel preview URLs, use separate storage. Private browsing, browser storage eviction, or clearing site data can remove saved work. Quota errors and unavailable storage leave Studio usable in memory and show a status message. Recent changes can be lost if the page closes before a save commits. This storage does not require an account, server API, or deployed database.

## Mathematical specification

### 1. Image sampling and metrics

Support browser-decodable JPEG, PNG, and WebP. The Studio supports up to 24 references and 24 candidates, a 15 MiB per-file limit, and a 24-megapixel decoded-dimension limit checked after decode. The file limit is checked before decode. The dimension check cannot prevent allocations made by the decoder. Apply EXIF orientation once through the decode path and verify with an oriented JPEG fixture. Request an sRGB readback, preserve aspect ratio, and downsample to a 128-pixel long edge. Drop fully transparent pixels, weight remaining samples by alpha, and report an error if total sample weight is zero.

- **Brightness** is alpha-weighted mean CIELAB lightness, divided by 100.
- **Saturation** is alpha-weighted mean HSV saturation computed from encoded sRGB. For a pixel with maximum channel value zero, saturation is zero.
- **Contrast** is the alpha-weighted 90th minus 10th percentile of Lab lightness, divided by 100. This measures tonal spread and limits the impact of isolated highlights and shadows.
- **Warmth** is the alpha-weighted mean Lab b*, with negative values toward blue and positive values toward yellow. Label it “Warmth” and explain that it is a color appearance proxy. Physical color temperature in kelvin cannot be recovered reliably from arbitrary edited photographs.

### 2. Per-photo palette and collection identity

Linearize sRGB using the standard inverse transfer curve, map to XYZ with the sRGB/D65 matrix, then convert to CIELAB with the D65 reference white. Use Euclidean Lab distance (ΔE76). Its simplicity makes it suitable for Lloyd K-means, although it is less perceptually uniform than ΔE2000 in some color regions.

For a normalized encoded sRGB channel `c`, linearize with `c/12.92` for `c ≤ 0.04045`, otherwise use `((c + 0.055)/1.055)^2.4`. Multiply linear RGB by the sRGB-to-XYZ matrix with rows `[0.4124564, 0.3575761, 0.1804375]`, `[0.2126729, 0.7151522, 0.0721750]`, and `[0.0193339, 0.1191920, 0.9503041]`. Divide XYZ by the D65 white `[0.95047, 1, 1.08883]`. Apply `f(t) = ∛t` above `δ³` and `t/(3δ²) + 4/29` otherwise, where `δ = 6/29`. The Lab coordinates are `[116f(Y/Yn) − 16, 500(f(X/Xn) − f(Y/Yn)), 200(f(Y/Yn) − f(Z/Zn))]`. For display, reverse the transforms, clip linear channels to [0, 1], apply the sRGB transfer curve, and round to the nearest byte.

Metrics use all visible pixels in the Canvas buffer. Alpha is the stored alpha byte divided by 255, which is equivalent to using bytes directly in these normalized statistics. A weighted percentile is the smallest L* whose cumulative alpha reaches the percentile threshold. Brightness, saturation, and contrast are fractions in [0, 1] displayed as percentages. Saturation is encoded HSV chroma divided by the maximum channel and is sensitive to small channel differences in shadows. Brightness describes the mean tone and contrast describes percentile spread. They omit spatial detail and contrast can miss isolated peaks. Cool–warm stays in raw b* units and does not measure color temperature or aesthetic quality.

For each photograph, combine identical encoded sRGB colors in a histogram weighted by integer alpha bytes and process distinct RGB values in ascending packed RGB order. Metrics use the full weighted histogram. For the palette, use every histogram entry when there are at most 2,048 distinct colors. For larger histograms, divide the cumulative alpha weight into 2,048 equal strata, select the color at each stratum midpoint, and combine repeated selections. Use weighted K-means++ with seed 42 for both palette levels. Pick the first center in proportion to weight and each later center in proportion to weight times squared distance to its nearest existing center. Lloyd updates run up to 12 iterations with up to five centers, stopping early when assignments stabilize. Ties go to the first center. Reseed empty clusters at the largest weighted residual or drop them if no residual remains. The final pass reports each occupied cluster's weighted centroid and coverage, descending by coverage. Stored Lab centroids retain full precision.

The collection palette reclusters per-photo centroids weighted by their within-photo coverage divided by the number of successfully analyzed photographs. Each successful photograph contributes one equal share regardless of resolution. Metric means are arithmetic means of per-photo metrics and variability is population standard deviation, `√(Σ(xᵢ − μ)²/N)`, in the same units. For a single photo, the between-photo deviation is zero. During analysis, the dashboard shows the completed subset with a count, and excludes failed analyses with a reason shown by photograph. The a*/b* plot shows per-photo palette centroids with circle area proportional to their collection weight. Lightness is omitted from the projection and overlapping marks can hide points.

Palette counts estimate visible color coverage after downsampling and subsampling. Small or finely patterned regions may disappear. A Lab centroid can fall outside sRGB and display clipping changes its appearance. Equivalent weighted color distributions in the sampled buffer yield the same per-photo analysis, independent of pixel order. Browser decode, orientation, color management, and interpolation can change that distribution.

### 3. Candidate fit and preference weights

Match compares a candidate's Visual DNA to the analyzed reference subset. It uses the aggregated reference palette and the four reference metric means and population standard deviations. Each swatch's coverage is normalized within its palette to unit mass. Let A be the candidate with shares p and B the reference with shares q.

- **Color similarity** uses symmetric coverage-weighted nearest-neighbor distance in CIELAB with ΔE76 as the ground distance. Each swatch finds its closest color in the other palette, and the two directed weighted means get equal weight. The full-penalty distance is 60 ΔE76.
- **Color distribution** uses a deterministic finite-direction sliced Wasserstein-1 distance. Project both weighted palettes onto each of 13 unit directions (three Lab axes, six face diagonals and four body diagonals). For each direction, sort the combined projected centroids by coordinate and integrate the absolute difference of the cumulative shares, then average the 13 costs. This is exact one-dimensional optimal transport for each projection. The average approximates three-dimensional mass displacement and uses a full-penalty distance of 30 projected Lab units.
- **Brightness, saturation, tonal contrast, and cool–warm** use absolute deviations from the reference means. Each full-penalty scale is the greater of two reference population standard deviations and a fixed floor. The floors are 0.35 for brightness, 0.45 for saturation, 0.35 for contrast, and 60 Lab b* units for cool–warm. This gives single-photo and zero-variance collections a finite tolerance and widens the score range for sufficiently diverse collections.

```text
dColor = 0.5 × [Σᵢ pᵢ minⱼ ΔE76(Aᵢ,Bⱼ) + Σⱼ qⱼ minᵢ ΔE76(Bⱼ,Aᵢ)]
W₁(u) = Σₖ |F_A(xₖ) − F_B(xₖ)| × (xₖ₊₁ − xₖ)
dDistribution = mean of W₁(u) over the 13 directions
dMetric = |candidateMetric − referenceMean|
component = 100 × (1 − clamp(distance / fullPenaltyScale, 0, 1))
overall = Σₖ normalizedWeightₖ × componentₖ
```

Here xₖ are the ordered projected centroids and each F is the weighted cumulative distribution. Both palette measures support unequal palette sizes and are invariant to swatch ordering up to floating-point precision. Color similarity can be perfect when both palettes have the same color locations with different coverage. Transport charges for moving the excess mass, so that case can still have a low distribution score. Both metrics respond to shifts in swatch locations, which gives color some overlapping influence. The fixed projections have directional bias and can miss differences between distinct distributions that agree along the sampled directions. Palette compression and the reference mean can also hide small accents or multiple styles within a collection. The scales are heuristic starting values.

Default weights are 40% color similarity, 20% distribution, and 10% each for the scalar metrics. Controls divide nonnegative values by their sum and fall back to the defaults when every control is zero. Reset restores the slider defaults. Match ranks on the unrounded weighted mean, preserves import order for ties, and places unscored photos after scored results. The interface displays one decimal place, with heuristic bands at 80 and 60 on the displayed value. Explanations select the highest and lowest component scores in a fixed component order. A compatibility score expresses agreement with a selected reference and weights. It carries no probability calibration or judgment of artistic quality.

### 4. Three-column grid and position locks

Use row-major indices `0..n−1` in three columns, with one possibly incomplete final row and a maximum of 24 photos. Compose keeps its own order. Collection continues to show reference order. A lock pairs a slot with a photo ID and constrains both manual swaps and optimization. New photos append. On removal, keep surviving locks whose indices are still occupied, release the other locks, and fill free slots in the remaining photos’ relative order. Reset restores reference order and unlocks all slots. Undo restores prior edits, including accepted optimization and reset, until membership changes or Studio reloads.

#### Spatial objective

For each photo pair, reuse the six Match distances with fixed tolerances (zero reference variance). Color similarity uses 60 ΔE76 and projected palette transport uses 30 Lab units. Brightness, saturation, tonal contrast, and cool–warm use 0.35, 0.45, 0.35, and 60 respectively. Clamp each distance divided by its tolerance to [0, 1], then sum with weights 0.40, 0.20, 0.10, 0.10, 0.10, and 0.10 to get a symmetric distance D in [0, 1]. Precompute the pair distances once per objective.

- **Transition loss** is mean `(D − t)² / max(t, 1 − t)²` over occupied horizontal and vertical neighbors. Row wraps and diagonals are excluded.
- **Balance loss** measures how differently visual features are distributed across the rows and columns. Each photo contributes brightness, saturation, tonal contrast, and its coverage-weighted Lab a* and b* centroids. Map each centroid axis x to `clamp((x + 128) / 256, 0, 1)`. For each axis of the grid, sum `size(group) × (mean(group, feature) − mean(sheet, feature))²` across occupied groups and all five features. Divide by `5 × photo count` and multiply by 4, the inverse of the maximum variance of values in [0, 1]. Average the row and column losses. Group size weights give incomplete rows proportional influence.
- **Clustering loss** is mean `max(0, 1 − D / 0.25)²` over occupied pairs at Manhattan distance one or two. This penalizes concentrations of very similar profiles over a wider neighborhood than the transition term.

Means over empty sets are zero. Each loss is normalized to [0, 1]. Component scores are `100 × (1 − loss)`, and the overall score is the weighted mean of component scores. The sheet feature mean only anchors spatial group deviations. Every term depends on which photos occupy neighboring positions or share a row or column.

| Mode | Neighbor target t | Transitions | Balance | Clustering |
| --- | ---: | ---: | ---: | ---: |
| Cohesive | 0.00 | 80% | 15% | 5% |
| Balanced | 0.40 | 25% | 60% | 15% |
| Dynamic | Collection-relative, capped at 0.75 | 65% | 25% | 10% |

Cohesive favors smooth transitions and can yield blocks of similar photos. Balanced emphasizes distributing features while tolerating larger jumps. Dynamic uses the sorted distances across all distinct photograph pairs. Set its target to the element at zero-based index `floor(0.90 × (pair count − 1))`, capped at 0.75. Collections without a pair have target zero. Squared deviations penalize distances on either side of the target. The targets and weights are heuristic. Palette and tonal statistics omit subject matter, photographic composition, and crop. Symmetric layouts can tie, and the distribution of available photos and locks limits feasible outcomes. Interpret scores within the same collection and mode.

#### Best of greedy and simulated annealing

Both searches start from the current order and use the same score. Greedy scans all unlocked swaps in slot order, applies the best improvement exceeding 10⁻¹⁰ points, and repeats until no swap improves the score. Annealing independently and uniformly samples two distinct unlocked positions for each proposal using the shared seeded PRNG (default seed 42). For proposal index `k = 0..4999`, use `T(k) = 0.02 × (0.0002 / 0.02)^(k / 4999)`. Define `Δ = (proposed score − current score) / 100`. Accept if Δ is nonnegative, otherwise accept with probability `exp(Δ / T)`. Retain whichever search produced the highest score and include the starting order as the first candidate. Equal final scores retain the earlier incumbent. With fewer than two movable slots or a score of 100, return immediately. The search guarantees no lower returned score and is heuristic about global optimality.

The worker receives only cached analyses, lock indices, mode, and seed. It precomputes distances and pair penalties in O(n²) and evaluates each proposal in O(n) at the three-column cap. Studio starts the worker when Compose has scores and at least two unlocked slots. It reuses the worker after a completed search and terminates in-flight work when canceled or obsolete. It returns the best order, both sets of scores, gain in points, elapsed worker milliseconds, and proposal count. The UI computes the current score from the same objective, terminates canceled or obsolete workers, and automatically opens a side-by-side comparison for review before committing the proposal. A failed photo analysis leaves manual editing available, with a retry action to enable scoring. Unaccepted proposals and undo history are session state.

## Phase 5A behavior

- Compose supports Edit, Preview, and Compare, with the proposal kept in session state. Side-by-side Compare opens after optimization. A saved Compare preference shows the current sheet until a new proposal exists. Users can choose the original or proposal for PNG export in Compare, and Preview exports the sheet it shows. Fit to screen scales the sheet to the viewport, with space for the editing controls.
- The PNG exporter decodes one original at a time and uses high-quality Canvas resampling and center cover cropping. Its three-column output has up to 1,600 pixels on a cell’s longest edge and up to 4,096 pixels on either sheet axis. Incomplete rows and transparency reveal the paper color. The cropped views and export share an aspect ratio. The existing objectives continue to use full-image analysis.
- Match applies presets in component order. Balanced uses 40/20/10/10/10/10, Color first 50/30/5/5/5/5, Light & mood 10/10/30/10/30/10, and Vibrancy 20/10/10/45/10/5. Editing any slider selects Custom. The existing normalization, score formulas, and ranking rules still apply.
- Optional manifest fields store the chosen preset and Compose view, crop, and fit. Schema version 2 and analysis cache version 1 continue to read existing records. Missing view preferences default to Edit, landscape 4:3, and fit off. Missing preset choices are inferred from exact saved slider values. The persisted `highContrast` key displays as Dynamic.

## Delivery plan

| Window (Eastern time) | Phase | Acceptance criteria |
| --- | --- | --- |
| Nov 28–29 | Scaffold and local ingestion | Static export builds and runs. The landing page opens the studio. Browse or drop multiple supported files, preview them in a three-column grid, remove individual photos, and clear the collection. Show count, metadata, loading, empty and error states. The layout works on desktop and mobile, and import makes no image-dependent network requests. |
| Nov 30 | Analysis and collection identity | Show four metrics, proportional swatches, and a labeled Lab scatter plot. Verify conversion, alpha weighting, orientation, deterministic clustering, and equal-photo weighting. Candidate fit remains a later phase. |
| Dec 1 | Candidate matching and preferences | Rank local candidates, explain six components, adjust weights, and promote candidates into the reference collection. |
| Dec 2 | Positioning and annealing | Users can move and lock photos with keyboard controls. Optimization preserves every ID and lock, handles incomplete rows and no-op cases, and returns energy at or below the starting energy. Compare against exhaustive feasible orders for a small fixture to characterize search quality. |
| Dec 2, aim for feature freeze by 5 PM | Polish and verify | Complete the end-to-end demo in a production build. Check keyboard navigation, mobile overflow, decode errors, and local-only behavior in Chrome and Safari where available. On a documented laptop/browser, profile a 24-photo batch and target grid optimization under one second while the UI remains responsive. Reserve the evening for fixes and demo rehearsal before 11:59 PM. |

MVP completion means local import and removal, four metrics and dominant colors, collection identity, candidate fit with a component breakdown, six feature weights and one grid preference, a three-column grid, explicit moves and locks, and annealing with a before/after objective. Use a small curated or synthetic fixture set for verification. If time slips, ship the local demo with the core workflow and defer deployment and optional polish.

Stretch scope includes Vercel deployment, additional presets and crop-aware or subject-aware grid objectives.

## Phase 2 verification

- `npm run build` exported static HTML for the landing and Studio routes and bundled the analysis worker as JavaScript. `npm run lint`, `npm run typecheck`, and `npm test` passed. The 14 automated tests include the four Phase 1 ingestion tests and ten analysis fixtures covering sRGB/Lab references and byte round trips, solid and mixed colors, alpha, deterministic clustering with an empty-center case, tone metrics, and collection add/remove and weighting.
- Headless Chromium 156 against the production export verified picker and drag-and-drop imports, an EXIF-rotated JPEG, transparent-image errors and retry, worker execution and cache reuse across section navigation, automatic analysis on add, removal and clearing, and no off-origin requests. Both routes were checked for overflow from 320 to 1440 CSS pixels, including the three-column mobile contact sheet.
- Browser verification was limited to Chromium. Canvas resampling, color handling, and decoder performance can vary across browsers. The 24 MP dimension check occurs after decode.

## Phase 3 verification

- All 24 Node tests pass, including 10 matching fixtures. They cover identical and dissimilar profiles, swatch reordering, unequal palette sizes, coverage changes, normalization, zero variance and variable references, weights, ranking, and reference replacement.
- Lint, standalone TypeScript checking, and the webpack static export pass. The export serves both the landing and Studio routes and runs the bundled analysis worker.
- Headless Chromium 156 passed the integration test against the export. It exercised separate multi-file upload, invalid-file handling, analysis failure and retry, an empty reference, ranking, weight adjustment and reset, navigation history, candidate promotion, reference removal and clearing, and Match layout at 320, 768, and 1440 CSS pixels. Adjusting weights, navigating, and promoting an analyzed candidate caused no new worker jobs. Observed requests were local asset reads or browser blob reads, with no request bodies.
- Phase 3 browser verification covered Chromium. The normalization scales and compatibility bands have synthetic fixture coverage and remain heuristic for real collections.

## Phase 4 verification

- All 32 Node tests passed, including eight composition fixtures. The optimizer matched the exhaustive best score across all three modes on the six-photo fixture. The tests also cover fixed seeds, exact ID and lock preservation, incomplete rows, zero through two movable slots, spatial scores, non-regression, collection changes, undo, and reset.
- Lint, standalone type checking, and production static export passed. The export contains static landing and Studio routes with bundled JavaScript workers.
- All four Chromium 156 integration tests passed against the export. They cover drag and keyboard swaps, locks, cancel and reject, before and after, accept, undo and reset, 24-photo membership changes, version 1 migration, reload and full browser reopening, and layouts from 320 to 1440 CSS pixels. The migrated cached analyses generated no new analysis jobs.
- On the AMD EPYC 9V74 cloud host, the 24-photo synthetic Chromium fixture completed 5,000 swaps in 48 ms of measured worker time, including objective setup. The timing excludes worker startup, image analysis, and rendering. Browser interaction was verified in Chromium. Other browsers and device performance remain unmeasured.

## Phase 5A performance and verification

Profiled Phase 4 main (`cf8e891`) and Phase 5A production exports on the same AMD EPYC 9V74 cloud host using headless Chromium 156 at 1440 × 900 and normal zoom. Ran each build three times with fresh browser contexts and 3,000 × 2,000 synthetic JPEGs. The six-photo case used six references and six candidates. The maximum case used 24 of each. Restore measured a reload with both sets saved. The table reports medians across runs in milliseconds, with counts labeled explicitly.

| Workflow | Before · 6 | Before · 24 | After · 6 | After · 24 |
| --- | ---: | ---: | ---: | ---: |
| Restore saved workspace (navigation to ready) | 137 | 217 | 151 | 227 |
| IndexedDB restore transaction | 36 | 88 | 37 | 89 |
| Import reference batch | 976 | 2604 | 930 | 2585 |
| Analyze imported references | 331 | 909 | 249 | 900 |
| Import and analyze candidate batch | 822 | 2614 | 727 | 2573 |
| Original image decode, median per photo | 49 | 29 | 27 | 29 |
| Analysis worker message round trip, median per photo | 21 | 13 | 14 | 10 |
| Workspace switch to paint, median | 32 | 32 | 31 | 34 |
| Weight adjustment to paint, median | 17 | 16 | 17 | 16 |
| Keyboard-style swap to paint | 31 | 18 | 30 | 28 |
| Optimize click to proposal | 101 | 165 | 132 | 157 |
| Compose worker message round trip | 33 | 83 | 39 | 72 |
| Compose worker runtime | 18 | 62 | 20 | 50 |
| IndexedDB write during import, median | 13 | 9 | 8 | 9 |
| IndexedDB write during interactions, median | 2 | 9 | 2 | 2 |
| Import and analysis long tasks (count) | 5 | 4 | 2 | 8 |
| Longest import and analysis task | 143 | 167 | 84 | 237 |
| Import and analysis writes (count) | 27 | 99 | 27 | 99 |
| Interaction writes (count) | 15 | 14 | 15 | 15 |

The optimizer runtime includes objective setup within the worker. The message round trip also includes worker startup, scheduling, and message delivery. Click-to-proposal includes Playwright action timing and the rendered controls. Analysis worker round trips include message and scheduling overhead. Navigation, sliders, and swaps use frame-based samples in the page. IndexedDB times cover complete transactions. Long-task observations exclude fixture creation and include import and analysis.

Display already used 640-pixel browser-generated previews. The longest main-thread tasks appeared during original-image import and analysis. The maximum case still has variable import stalls, while live weights typically paint within one frame and interaction samples had no long tasks. The import write counts reflect photo ingestion, analysis-result commits, and preference changes. Phase 5A avoids rerendering unchanged workspaces on unrelated state updates, reuses Match ranking across unrelated renders, and memoizes Compose's current score. The measurements show mixed latency changes on this synthetic workload. Image decoding and storage behavior vary by device, and the data do not establish the cause of the reported intermittent slowness.

The 35 Node tests, lint, standalone TypeScript check, and production static export passed. Four Chromium integration tests exercised the exported application at normal zoom from 320 to 1440 CSS pixels. They cover presets and manual weights, lock and move controls, matching crops in Compare, download dimensions and pixel content from the original files, preference and cache restoration, v1 migration, and v2 manifest compatibility. Additional browsers and device performance remain unmeasured.

## Phase 5B Visual Fingerprint

The fingerprint is a procedural artwork based on measured CIELAB values and photo metrics. Its placement, shape, and texture are artistic mappings with no calibration as measures of taste. The Color Map remains the direct a*/b* projection of the per-photo centroids with exact source photo membership. In the collection view, dot area is proportional to its within-photo coverage divided by the analyzed photo count. In the single-photo view, dot area is proportional to within-photo coverage. The inspector reports both weights and identifies the source via its numbered thumbnail and secondary filename. Collection weights always divide by all successful references, including while one photograph is selected. A single tab stop enters the dot group, where arrow keys move through centroids. The independent native color list also includes coincident dots. The figure uses per-photo centroids exclusively.

Each successful photo contributes a canonical record of its four metrics and its ordered palette’s full-precision Lab triples and weights. Sort these records lexically by their serialized values before aggregating the fingerprint profile with the existing equal-photo clustering. The particle model uses a fixed seeded sampling sequence over those canonical measurements. Names, photo IDs, metadata, order of import, and collection name are excluded from generation. Analysis displays the same canonical collection profile used on the poster. Swatches receive 24,000 particles through largest-remainder rounding of coverage quotas, with ties resolved in palette order. Each particle uses its swatch’s sRGB display color.

### Phase 5B.2 artwork model

The 1,200 × 520 plate projects a 3D field around the measured Lab centers. Assign per-photo swatches to their nearest collection center by ΔE76. A regularized coverage-weighted second moment sets local dispersion and direction. Coverage selects the source centers that form lobes within each cluster. A bounded camera projection gives depth and allows nearby volumes to overlap. A solid palette has a small dispersion floor and stays compact. The preview, artwork and poster share the same generated field and automatic neutral substrate.

See the [Phase 5B.2 geometry study](docs/phase-5b-geometry/README.md) for the reproducible mapping, experimental and final comparison renders, sample measurements, and verification. These are artistic mappings of color data.

### Phase 5B.1 artwork model (historical)

The rendered field is a projection of layered ribbons in the 1,200 × 520 logical plate. Compute the coverage-weighted Lab centroid and RMS ΔE76 spread of collection swatches. Normalize the spread by 50 Lab units and cap it at 1. Swatch offsets from the centroid are linear in relative a*, b*, and lightness. Each ribbon’s reach is `360 + 150√coverage`. Ribbon width adds terms for normalized palette spread, contrast deviation, and the capped coverage-weighted RMS ΔE76 residual of per-photo centroids assigned to their nearest swatch. The residual approximates dispersion from the available centers. It omits within-cluster pixel variance.

A signed longitudinal coordinate comes from the sum of one uniform and 0.2 times another, divided by 0.6 and offset by −1. The transverse coordinate is sampled uniformly, quantized onto fibers for 80% of particles, then given narrow jitter. Cross-sections taper by `(1 − t²)^0.65`. Sine and cosine project these sections as continuous folds. Saturation sets twist, mean warmth and the seeded phase set the sweep, warmth deviation influences bend frequency, and mean contrast plus brightness deviation set bend height. The same Lab data thus control color, relative arrangement, and overall geometry. Particle size varies with the fold angle and seeded noise, and opacity rises with size. A uniform inset fit bounds exceptional extrema. The substrate uses neutral charcoal for mixed tonal palettes with at least 18% of coverage at L* ≥ 54 and 18% at L* ≤ 26. Otherwise, it chooses light paper or near-black by maximizing the coverage-weighted absolute lightness difference from nominal L* 94 and 9.

### Analysis readings, exports, and samples

Light & tone reads the same unmodified collection means and population deviations. Lower and upper mean cutoffs for brightness, saturation, and contrast are 35/65%, 25/55%, and 25/60%. Values strictly outside those bands receive directional descriptions. Warmth magnitude through 5 b* is near neutral, above 5 through 15 b* is slight, and above 15 b* is directional. Across multiple photos, variation through 8 percentage points (5 b* for warmth) is fairly consistent and variation from 15 points (12 b*) is wide. Intermediate values indicate some variation. The thresholds are editorial heuristics. Warmth is the blue–yellow tendency measured in Lab.

Canvas reuses the same coordinates for the on-screen preview and both PNG exports. The artwork exports at 2,400 × 1,040 and the editorial poster at 2,400 × 2,800. PNG pixels are reproducible for the same inputs in the tested browser. Decoder and resampling differences can change input features across browsers, and font and rasterization differences can change encoded output. Generation consumes the current reference results and is memoized across name, Color Map, candidate, and preference changes. The Canvas redraws when the fingerprint changes. The collection name is an optional field on the existing IndexedDB manifest, compatible with older records.

Afterglow, Blue Hour, and Chroma each include six references and three candidates. Downloads are same-origin static assets. Sample loading validates and decodes both sets before the application switches their membership in one React update, then uses the standard worker and IndexedDB pathways. Existing photos in either set require explicit replacement confirmation. Failed preparation and conflicting photo-set edits preserve the existing photo sets. Creator, source, license, and modification records appear in [sample photography credits](public/samples/credits.html). The bundled files match the bytes and SHA-256 records in the pinned [Moquette Backgrounds collection manifest](https://github.com/moquette/backgrounds/blob/94ea67657c9a70afc899a2d3d24201d41bcd2c62/collection.json).

### Phase 5B.1 verification

All 41 Node tests, seven Chromium integration tests, lint, standalone TypeScript checking, and the production static export passed. The Chromium tests cover thumbnail selection, focus and arrow navigation, touch, identical Lab centers, source previews, layout at 320–1440 CSS pixels, workspace and cache restoration, Match and Compose, and both PNGs. The two exports produced identical bytes on repeat at desktop and mobile viewport sizes. The artwork and the poster’s artwork region also matched in a normalized pixel comparison within the allowed rasterization tolerance.

The production timings below are medians of five reloads from IndexedDB in headless Chromium 156 on AMD EPYC 9V74 at 1440 × 900. The 24-reference fixture adds 18 copies of one Afterglow original. The Canvas timings measure draw command submission. Decoding, analysis, PNG encoding, and final compositing are outside the timed stages.

| References | Generation | Canvas draw |
| --- | ---: | ---: |
| Afterglow · 6 | 9.1 ms | 28.7 ms |
| Blue Hour · 6 | 10.2 ms | 14.9 ms |
| Chroma · 6 | 11.4 ms | 20.4 ms |
| Afterglow capacity fixture · 24 | 13.8 ms | 16.1 ms |

Timing varies across reloads and devices. Browser verification is limited to Chromium, with touch emulation for the phone workflow. The interpretation thresholds and the artwork assessment are editorial. See the [experiment comparisons and screenshots](docs/phase-5b-refinement/README.md).

### Original Phase 5B verification

Measured the fully analyzed workspace after an IndexedDB reload at 1440 × 900 and normal zoom in headless Chromium 156 on an Intel Xeon Platinum 8370C cloud host. The representative set used six Chroma references. The capacity fixture used six Afterglow references plus 18 re-imported preview derivatives. Each row is one recorded browser sample in milliseconds.

| Analyzed references | Fingerprint generation | Canvas drawing |
| --- | ---: | ---: |
| 6 | 11.0 | 9.3 |
| 24 | 12.6 | 4.0 |

Generation includes canonicalization, reclustering, allocation, sampling, and fitting. Draw time covers the Canvas 2D calls. The measurements omit decoding, worker analysis, PNG encoding, and browser compositing. Timing varies with hardware, browser scheduling, and collection geometry. Each frame submits 9,600 marks, regardless of the number of photographs.

The Node suite covers order and filename invariance, determinism, proportional allocation, spatial differences, and empty, single-photo, monochromatic, and saturated profiles. Chromium covers picker and sample imports, confirmed replacement and cancellation, failed replacement during candidate preparation, Color Map hover, keyboard and touch, collection name persistence, and byte-identical PNG output across viewport sizes. The existing Studio suite covers the recovery, migration, Match, and Compose workflows on the production static export. Chromium is the browser exercised for Phase 5B.

Review the captured [Afterglow](docs/phase-5b/fingerprint-afterglow.png), [Blue Hour](docs/phase-5b/fingerprint-blue-hour.png), [Chroma](docs/phase-5b/fingerprint-chroma.png), and [mobile Chroma](docs/phase-5b/fingerprint-mobile.png) figures.

## Phase 5C scientific evaluation

The study compares the shipped annealer against original order, seeded random order, and best-improvement greedy swaps on 40 licensed and synthetic fixtures with 6–24 photos. It includes 30 seeds per stochastic comparison and exhaustive six-photo optima. Match uses controlled pixel transformations and all four presets with individual weight perturbations. Fingerprint checks use canonical-model hashes and projected spatial statistics. Repeated Chromium runs separate isolated algorithm measurements from interaction latency on the static export.

Annealing hit all 720 six-photo exact optima, with mixed results against greedy on larger grids. Dynamic increased typical neighbor distance, although licensed layouts stayed below its fixed target on average. Match scores decreased with stronger edits in the tested directions. Spatial rearrangement exposed the effect of raster-dependent palette sampling, and the smallest weight changes only changed the top candidate in near ties. All 210 fingerprint invariance checks passed. These observations characterize the measured objectives, fixtures, and browser.

See the [evaluation report and reproduction commands](docs/evaluation/README.md#reproduce). From the Phase 5C revision, serve the production export and run `scripts/evaluation/run.mjs` and `scripts/evaluation/interactions.mjs` with the documented Chromium setup. Then regenerate the summaries and figures with `scripts/evaluation/summarize.py`.

## Phase 5D evidence-based refinement and feature freeze

Studio uses the best of independent greedy and annealing searches. Dynamic derives its neighbor target from the collection. The analysis worker canonicalizes the sampled color distribution, with cache version 2 regenerated from stored originals. Color Map keeps its fixed-scale default and can zoom to the visible colors. Collection surfaces the sample studies above the contact sheet.

The [refinement report](docs/evaluation/refinement/README.md) records controlled comparisons, unsuccessful trials, verification, and contact sheets for subjective review. Phase 5C results remain in their original directory.

## Risks and decisions to review

| Risk | Planned response |
| --- | --- |
| Large, malformed, or unsupported images | Process one at a time, bound sample and file sizes, validate dimensions, and keep failures isolated. Decoder allocation can still spike. Profile large inputs and reduce the cap if needed. |
| Cross-browser color, orientation, and worker behavior | Verify sRGB and orientation fixtures, actual Safari and Chrome behavior where available, and worker loading in the production export. Expect small resampling and color-management differences. |
| Multimodal collections and score interpretation | A single mean can sit between distinct visual styles. Show swatches and component differences to make the approximation visible. Treat thresholds as design parameters and tune on controlled examples. |
| Optimizer quality under narrow constraints | Test adversarial locks and incomplete rows, retain the best result, and inspect objective changes on a curated sequence. Manual positioning remains available. |
| Schedule and interaction complexity | Keep one workspace, one reference collection, a capped candidate list, fixed three columns, and button-based moves. Freeze optional work until the end-to-end path passes. |

The static browser-only architecture, 24-photo cap, Lab-based cool–warm proxy, six default weights, and preservation of still-valid locked positions on removal are approved. See DESIGN.md for the visual system.
