# Chromatic

**Status** — Phase 2 implements browser-only image analysis and the Visual DNA workspace. Phase 1 is deployed on Vercel.

**Deadline** — Wednesday, December 2, 2026, at 11:59 PM Eastern time.

Chromatic turns visual preferences into measurable controls. A user builds a reference collection, sees its palette and tonal profile, evaluates a candidate photo, and arranges the reference photos in a three-column grid with optional position locks. The product should make clear what changed when the user adjusts a weight or optimizes the grid.

Before Phase 1, the checkout had a README, a Node-oriented `.gitignore` with Next.js exclusions, and one commit (`52851bf`). Phase 1 adds the package manifest, static Next.js shell, local collection workspace, tests, and design system. The sampling, metrics, and palette sections below describe the implemented analysis. Candidate matching and grid optimization remain planned. The approved MVP cap is 24 photos.

## Stack and architecture

| Choice | Evaluation |
| --- | --- |
| Next.js App Router | Keep the proposed stack. Use a static landing page and a separate client workspace route. Target static export so the app can be served from Vercel or any static host. Verify the production export early, especially worker loading and asset paths. |
| TypeScript | Use strict types for metrics, photo IDs, grid slots, and worker messages. Keep algorithm modules callable from Node-based tests with typed array fixtures. |
| Tailwind CSS | Use for layout and responsive styling. Define typography, surfaces, spacing, and focus colors in CSS variables. Keep palette swatches data-driven. |
| Canvas 2D and Web Workers | Decode and downsample locally using browser APIs. Transfer the small pixel buffer to a dedicated worker for feature extraction and optimization. Use ordinary Canvas 2D for readback so worker-side canvas support is optional. |
| Vercel | Suitable for eventual static hosting. A local production demo is sufficient for the MVP deadline. Keep user photos outside the hosting and image optimization pipeline. |

Use Next.js, React, TypeScript, Tailwind, and browser APIs. Reuse scaffold tooling for verification where practical. Do not add a numerical library, external AI API, database, authentication, analytics, or photo persistence. User files, previews, derived metrics, and settings live in session memory. The browser may fetch application assets. Photo bytes, metadata, previews, and computed features must never be sent to a server.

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
  workers/
    analysis.worker.ts         Per-photo analysis of transferred RGBA buffers
    protocol.ts                Typed requests and results keyed by photo ID
tests/                         Algorithm fixtures and invariants
```

The collection hook owns local files, preview URLs, downsampled sRGB buffers, and cached analysis outcomes keyed by the imported photo IDs. The Canvas adapter draws the original image separately at 128 pixels for analysis and up to 640 pixels for display. Starting analysis sends one transferable RGBA copy at a time to a dedicated worker. Collection changes keep completed results and analyze only newly added photographs. Removing a pending photograph cancels its job and stale results cannot reinsert deleted photos. The studio shares its state across the workspace section anchors. Reload clears the collection and its cache. The collection profile clusters at most 120 weighted centroids on the main thread.

Next.js uses webpack for development and production builds. With the current Next.js lockfile, Turbopack emitted the worker URL as raw TypeScript, whereas webpack bundles the worker and its imports into exported JavaScript. Both routes remain static.

Use a photo-first workspace with a dominant three-column contact sheet and a compact inspector for identity, fit, and preferences. Use restrained editorial typography, neutral surfaces, prominent palette swatches, and readable metric labels. Keep the grid at three columns on narrow screens and move the inspector below it. Use labeled buttons and keyboard-operable slot controls. A consistent crop belongs to the grid preview. Analyze the entire photo.

## Mathematical specification

### 1. Image sampling and metrics

Support browser-decodable JPEG, PNG, and WebP. Start with a 24-photo reference cap plus one candidate, a 15 MiB per-file limit, and a 24-megapixel decoded-dimension limit checked after decode. The file limit is checked before decode. The dimension check cannot prevent allocations made by the decoder. Apply EXIF orientation once through the decode path and verify with an oriented JPEG fixture. Request an sRGB readback, preserve aspect ratio, and downsample to a 128-pixel long edge. Drop fully transparent pixels, weight remaining samples by alpha, and report an error if total sample weight is zero.

- **Brightness** is alpha-weighted mean CIELAB lightness, divided by 100.
- **Saturation** is alpha-weighted mean HSV saturation computed from encoded sRGB. For a pixel with maximum channel value zero, saturation is zero.
- **Contrast** is the alpha-weighted 90th minus 10th percentile of Lab lightness, divided by 100. This measures tonal spread and limits the impact of isolated highlights and shadows.
- **Warmth** is the alpha-weighted mean Lab b*, with negative values toward blue and positive values toward yellow. Label it “Cool–warm” and explain that it is a color appearance proxy. Physical color temperature in kelvin cannot be recovered reliably from arbitrary edited photographs.

### 2. Per-photo palette and collection identity

Linearize sRGB using the standard inverse transfer curve, map to XYZ with the sRGB/D65 matrix, then convert to CIELAB with the D65 reference white. Use Euclidean Lab distance (ΔE76). Its simplicity makes it suitable for Lloyd K-means, although it is less perceptually uniform than ΔE2000 in some color regions.

For a normalized encoded sRGB channel `c`, linearize with `c/12.92` for `c ≤ 0.04045`, otherwise use `((c + 0.055)/1.055)^2.4`. Multiply linear RGB by the sRGB-to-XYZ matrix with rows `[0.4124564, 0.3575761, 0.1804375]`, `[0.2126729, 0.7151522, 0.0721750]`, and `[0.0193339, 0.1191920, 0.9503041]`. Divide XYZ by the D65 white `[0.95047, 1, 1.08883]`. Apply `f(t) = ∛t` above `δ³` and `t/(3δ²) + 4/29` otherwise, where `δ = 6/29`. The Lab coordinates are `[116f(Y/Yn) − 16, 500(f(X/Xn) − f(Y/Yn)), 200(f(Y/Yn) − f(Z/Zn))]`. For display, reverse the transforms, clip linear channels to [0, 1], apply the sRGB transfer curve, and round to the nearest byte.

Metrics use all visible pixels in the Canvas buffer. Alpha is the stored alpha byte divided by 255, which is equivalent to using bytes directly in these normalized statistics. A weighted percentile is the smallest L* whose cumulative alpha reaches the percentile threshold. Brightness, saturation, and contrast are fractions in [0, 1] displayed as percentages. Saturation is encoded HSV chroma divided by the maximum channel and is sensitive to small channel differences in shadows. Brightness describes the mean tone and contrast describes percentile spread. They omit spatial detail and contrast can miss isolated peaks. Cool–warm stays in raw b* units and does not measure color temperature or aesthetic quality.

For the per-photo palette, use all visible pixels when there are at most 2,048. For larger buffers, split the visible pixels in row order into 2,048 contiguous strata, draw one pixel per stratum with seed 32, and multiply its alpha by the stratum size. Use weighted K-means++ with seed 42 for both palette levels. Pick the first center in proportion to weight and each later center in proportion to weight times squared distance to its nearest existing center. Lloyd updates run up to 12 iterations with up to five centers, stopping early when assignments stabilize. Ties go to the first center. Reseed empty clusters at the largest weighted residual or drop them if no residual remains. The final pass reports each occupied cluster's weighted centroid and coverage, descending by coverage. Stored Lab centroids retain full precision.

The collection palette reclusters per-photo centroids weighted by their within-photo coverage divided by the number of successfully analyzed photographs. Each successful photograph contributes one equal share regardless of resolution. Metric means are arithmetic means of per-photo metrics and variability is population standard deviation, `√(Σ(xᵢ − μ)²/N)`, in the same units. For a single photo, the between-photo deviation is zero. During analysis, the dashboard shows the completed subset with a count, and excludes failed analyses with a reason shown by photograph. The a*/b* plot shows per-photo palette centroids with circle area proportional to their collection weight. Lightness is omitted from the projection and overlapping marks can hide points.

Palette counts estimate visible color coverage after downsampling and subsampling. Small or finely patterned regions may disappear. A Lab centroid can fall outside sRGB and display clipping changes its appearance. The same pixel buffer and order yield the same output, with small cross-browser differences possible in decoded or resampled pixels.

### 3. Candidate fit and preference weights

For palettes A and B, compute a symmetric coverage-weighted nearest-center distance:

```text
dPalette(A,B) = 0.5 × [Σᵢ pᵢ minⱼ ΔE76(Aᵢ,Bⱼ) + Σⱼ qⱼ minᵢ ΔE76(Bⱼ,Aᵢ)]
dDistribution(A,B) = 0.5 × [TV(assign(A→B), q) + TV(assign(B→A), p)]
d = [min(dPalette/60, 1), dDistribution, |Δbrightness|, |Δsaturation|, |Δcontrast|, min(|Δwarmth|/60, 1)]
D = √(Σₖ wₖ dₖ² / Σₖ wₖ)
fit = round(100 × (1 − D))
```

Compare the candidate's palette and metrics to the collection profile. Use the same distance function for photo pairs in the grid. The color similarity term measures the proximity of swatch locations with coverage weighting. For the color distribution term, assign each source swatch’s coverage to the closest destination swatch in Lab and sum the resulting shares per destination. Compare those shares to the actual destination shares using total variation (half the sum of absolute differences), then average across both directions. This detects coverage changes when the palettes share the same colors. Nearest-swatch boundaries can make the distance sensitive to small shifts when swatches are close. The fixed divisors of 60 Lab units are initial calibration parameters. They give scores a consistent scale across uploads. Check them on curated examples before tuning.

Use approved defaults of **40% color similarity, 20% color distribution, 10% brightness, 10% saturation, 10% contrast, and 10% warmth**. Provide six customizable nonnegative weight controls and a reset in a later phase. Require at least one positive weight. Show a fit score out of 100 and surface the largest weighted squared differences with the candidate and reference values. The score expresses agreement with the selected reference and weights. It has no statistical calibration or universal aesthetic meaning.

### 4. Three-column grid and position locks

Use row-major indices `0..n−1` internally with three columns and one possibly incomplete final row. A lock maps a slot to a photo ID and is a hard constraint. Provide an accessible move/swap control and a lock toggle on occupied slots. Reject moves involving locked slots. Append new photos. On deletion, release the deleted photo's lock and any lock whose slot falls outside the new grid, notifying the user. Keep all other locked indices fixed and fill free slots in the remaining photos' relative order.

Precompute pairwise weighted distances and build edges between occupied horizontal and vertical neighbors. Skip row wraps, diagonals, and empty cells. Minimize the following average edge energy:

```text
E(order) = mean over occupied edges (D(photoᵢ, photoⱼ) − t)²
```

The cohesion-to-variety control sets the target adjacent distance `t` between 0 and 0.6, initially 0. This changes the preferred amount of local contrast. Show the same energy definition before and after optimization for fixed settings, with lower labeled as closer to the target.

Initialize from the current valid order. Sample two distinct unlocked positions uniformly and propose a swap. Accept downhill and equal-energy moves. Accept uphill moves with probability `exp(−ΔE/T)`. Start with about 5,000 proposals and geometrically cool from 0.02 to 0.0002. Track and return the best arrangement seen, including the initial order. Use a seed for repeatability and retain the starting order on ties. With fewer than two movable photos, zero edges, or a zero-energy starting order, return immediately. Precomputation costs O(n²) pair distances and a full energy pass O(n) per proposal. At the MVP cap, start with full passes and only introduce local edge updates if profiling warrants them. Annealing searches for a good feasible arrangement and offers no global optimality guarantee at this budget.

## Delivery plan

| Window (Eastern time) | Phase | Acceptance criteria |
| --- | --- | --- |
| Nov 28–29 | Scaffold and local ingestion | Static export builds and runs. The landing page opens the studio. Browse or drop multiple supported files, preview them in a three-column grid, remove individual photos, and clear the collection. Show count, metadata, loading, empty and error states. The layout works on desktop and mobile, and import makes no image-dependent network requests. |
| Nov 30 | Analysis and collection identity | Show four metrics, proportional swatches, and a labeled Lab scatter plot. Verify conversion, alpha weighting, orientation, deterministic clustering, and equal-photo weighting. Candidate fit remains a later phase. |
| Dec 1 | Preferences, positioning, and annealing | Users can move and lock photos with keyboard controls. Optimization preserves every ID and lock, handles incomplete rows and no-op cases, and returns energy at or below the starting energy. Compare against exhaustive feasible orders for a small fixture to characterize search quality. |
| Dec 2, aim for feature freeze by 5 PM | Polish and verify | Complete the end-to-end demo in a production build. Check keyboard navigation, mobile overflow, decode errors, and local-only behavior in Chrome and Safari where available. On a documented laptop/browser, profile a 24-photo batch and target grid optimization under one second while the UI remains responsive. Reserve the evening for fixes and demo rehearsal before 11:59 PM. |

MVP completion means local import and removal, four metrics and dominant colors, collection identity, candidate fit with a component breakdown, six feature weights and one grid preference, a three-column grid, explicit moves and locks, and annealing with a before/after objective. Use a small curated or synthetic fixture set for verification. If time slips, ship the local demo with the core workflow and defer deployment and optional polish.

Stretch scope includes Vercel deployment, export, local saved sessions, drag-and-drop reordering, presets, batch candidate ranking, richer palette comparison with optimal transport, and crop-aware or composition-aware grid objectives.

## Phase 2 verification

- `npm run build` exported static HTML for the landing and Studio routes and bundled the analysis worker as JavaScript. `npm run lint`, `npm run typecheck`, and `npm test` passed. The 14 automated tests include the four Phase 1 ingestion tests and ten analysis fixtures covering sRGB/Lab references and byte round trips, solid and mixed colors, alpha, deterministic clustering with an empty-center case, tone metrics, and collection add/remove and weighting.
- Headless Chromium 156 against the production export verified picker and drag-and-drop imports, an EXIF-rotated JPEG, transparent-image errors and retry, worker execution and cache reuse across section navigation, automatic analysis on add, removal and clearing, and no off-origin requests. Both routes were checked for overflow from 320 to 1440 CSS pixels, including the three-column mobile contact sheet.
- Browser verification was limited to Chromium. Canvas resampling, color handling, and decoder performance can vary across browsers. The 24 MP dimension check occurs after decode.

## Risks and decisions to review

| Risk | Planned response |
| --- | --- |
| Large, malformed, or unsupported images | Process one at a time, bound sample and file sizes, validate dimensions, and keep failures isolated. Decoder allocation can still spike. Profile large inputs and reduce the cap if needed. |
| Cross-browser color, orientation, and worker behavior | Verify sRGB and orientation fixtures, actual Safari and Chrome behavior where available, and worker loading in the production export. Expect small resampling and color-management differences. |
| Multimodal collections and score interpretation | A single mean can sit between distinct visual styles. Show swatches and component differences to make the approximation visible. Treat thresholds as design parameters and tune on controlled examples. |
| Optimizer quality under narrow constraints | Test adversarial locks and incomplete rows, retain the best result, and inspect objective changes on a curated sequence. Manual positioning remains available. |
| Schedule and interaction complexity | Keep one workspace, one reference collection, one candidate, fixed three columns, and button-based moves. Freeze optional work until the end-to-end path passes. |

The static browser-only architecture, 24-photo cap, Lab-based cool–warm proxy, six default weights, and preservation of still-valid locked positions on removal are approved. See DESIGN.md for the visual system.
