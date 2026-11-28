# Phase 5B.2 · Data-driven generative geometry

The study starts from Phase 5B.1 on main, `01b588f`. Each bundled profile uses its six reference JPEGs through the existing Chromium decode, 128-pixel sampling, and analysis path. The two controls are synthetic photo analyses. Monochromatic has one solid `#929292` photo. Diverse synthetic has three equally weighted three-pixel photos with blue, red, yellow, green, off-white and near-black samples and unequal color coverage. The exact inputs and camera parameters are in the [study source](study.mts) and [experimental geometry](experiments.mts).

## Contact sheets

Each cell presents the full 1,200 × 520 logical plate at the same display scale. Geometry is centered by the projected bounds and contracts uniformly only when it would exceed the 28 px inset. This fit can reduce apparent differences in absolute spread. The monochrome plates use the same particle positions, sizes, opacity, and draw order with a single ink and substrate. They are a structure comparison independent of palette color.

| Renders | Measured color | Single ink |
| --- | --- | --- |
| Weighted clusters, interconnected structure, and covariance field | [Experimental contact sheet](experiments-color.png) | [Experimental monochrome sheet](experiments-monochrome.png) |
| Phase 5B.1 ribbon and the selected local covariance sculpture | [Final comparison](final-color.png) | [Final monochrome comparison](final-monochrome.png) |

Poster proofs use the application’s 2,400 × 2,800 poster exporter, with copies reduced to 900 × 1,050 for review. [Afterglow](poster-afterglow.png) · [Blue Hour](poster-blue-hour.png) · [Chroma](poster-chroma.png) · [Monochromatic](poster-monochromatic.png) · [Diverse synthetic](poster-diverse-synthetic.png)

## Measured collection profiles

Each cell gives the mean ± across-photo population SD. Brightness, saturation, and contrast use percentage units with deviations in percentage points. Warmth is Lab b*. The last column reports coverage-weighted SD across the collection palette's Lab centers, in Lab units.

| Sample | Brightness | Saturation | Light–dark contrast | Warmth | Palette SD (L*, a*, b*) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Afterglow | 43.1 ± 12.7 | 41.5 ± 15.1 | 51.5 ± 14.5 | +8.4 ± 8.9 | 20.2, 5.9, 16.9 |
| Blue Hour | 45.5 ± 8.1 | 32.3 ± 6.9 | 53.2 ± 11.1 | −12.1 ± 3.9 | 17.2, 3.0, 13.8 |
| Chroma | 45.5 ± 16.8 | 42.1 ± 12.6 | 47.5 ± 6.8 | −2.4 ± 10.1 | 21.6, 5.2, 18.2 |
| Monochromatic | 60.6 ± 0.0 | 0.0 ± 0.0 | 0.0 ± 0.0 | 0.0 ± 0.0 | 0.0, 0.0, 0.0 |
| Diverse synthetic | 47.4 ± 6.0 | 70.8 ± 23.5 | 58.0 ± 20.8 | −1.4 ± 26.5 | 26.2, 37.7, 51.1 |

| Sample | Collection swatches and coverage |
| --- | --- |
| Afterglow | `#3A2A21` 30.2%, `#A26C41` 25.7%, `#847774` 22.1%, `#B9CAE1` 13.0%, `#3A4563` 9.1% |
| Blue Hour | `#8C94AE` 38.7%, `#403842` 38.7%, `#678DCD` 11.5%, `#A27E63` 6.5%, `#535FA2` 4.7% |
| Chroma | `#2D3142` 31.9%, `#615947` 26.8%, `#9BB8E4` 24.0%, `#A69E77` 15.4%, `#BE6038` 1.9% |
| Monochromatic | `#929292` 100% |
| Diverse synthetic | `#192EB1` 33.3%, `#E6202B` 22.2%, `#F8D889` 22.2%, `#14AC69` 11.1%, `#17161C` 11.1% |

The samples have similar mean brightness and much more spread along L* and b* than a*. Blue Hour has the least spread on all three palette axes, the lowest mean saturation, and about 77% of its coverage in two swatches. Afterglow and Chroma are close in mean saturation and palette spread. Chroma has greater photo-to-photo brightness and warmth variation, and its vivid rust accent accounts for only 1.9%. The deliberately diverse control has roughly twice Chroma's b* spread and seven times its a* spread.

The existing Match measures give coverage-weighted symmetric nearest-swatch ΔE76 of 17.9 for Afterglow / Blue Hour, 16.6 for Afterglow / Chroma, and 15.1 for Blue Hour / Chroma. Mean sliced transport over the 13 existing Lab directions is 11.9, 9.1, and 9.0 projected Lab units respectively. These distances establish color-profile differences within this sample. They supply no threshold for distinguishable artwork.

## Geometry experiments and selection

- **Weighted clusters** project the measured palette centers and wrap each in warped volume samples. Coverage controls count and cloud radius. This preserves a clear relation between a swatch and its mass, but can read as a row of separate puffs in the diverse synthetic plate.
- **Interconnected structure** assigns part of each cluster to curved paths toward its two strongest neighbors. Affinity is the square root of the neighboring coverage times a Gaussian of ΔE76 with a 26-unit width. Paths reveal relationships in the bundled profiles, while the synthetic control’s remote clusters remain largely separate. The bridges smooth gaps and can merge regions with different densities.
- **Covariance field** uses the local weighted second moment of per-photo palette centers assigned by nearest ΔE76. The covariance stretches and orients the volume samples, revealing elongation that the isotropic models omit. Each swatch's field is still centered on a single position.
- **Local covariance sculpture** starts each particle near a coverage-selected source center within its group. This retains local lobes and voids while the covariance gives them a shared direction. The oblique camera gives chromatic displacement more space and limits perspective. The single gray control collapses to a compact form and the diverse control retains isolated groups with oblique extensions. In the named samples Blue Hour reads as a smaller, denser core with a trailing accent. Chroma is broader and more diffuse, while Afterglow shows a more open upper region and a denser, warm lower mass.

The local covariance sculpture was selected for its visible internal structure, interpretable links to the photo measurements, and similar rendering cost to the alternatives. The monochrome sheet also shows residual similarities. To quantify them, the study counts particle centers in 20 × 20 logical-pixel cells. The first number below is intersection over union for cells with at least five centers, where 1 means identical occupancy. The second is Jensen–Shannon divergence in bits for the full normalized center-count grids, where 0 means identical density.

| Model | Afterglow / Blue Hour | Afterglow / Chroma | Blue Hour / Chroma |
| --- | ---: | ---: | ---: |
| Ribbon | 0.441 / 0.453 | 0.648 / 0.195 | 0.600 / 0.284 |
| Weighted clusters | 0.748 / 0.185 | 0.544 / 0.313 | 0.532 / 0.351 |
| Interconnected structure | 0.766 / 0.161 | 0.510 / 0.325 | 0.486 / 0.374 |
| Covariance field | 0.737 / 0.196 | 0.601 / 0.293 | 0.670 / 0.219 |
| Local covariance sculpture | 0.654 / 0.286 | 0.737 / 0.175 | 0.668 / 0.186 |

The selected model had the lowest Afterglow / Blue Hour overlap among the new approaches. Interconnected structure had the lowest Afterglow / Chroma and Blue Hour / Chroma overlap. The ribbon had lower occupancy overlap and higher density divergence than the selected model for all three pairs. Its horizontal bands move around the frame, which the grid counts detect even when the overall form reads as similar. Geometry selection used the artwork review as well as the grid measurements. Afterglow and Chroma remain especially similar in overall footprint.

The selected model's central 90% spans on x and y are 404 × 341 px for Afterglow, 300 × 284 for Blue Hour, 408 × 329 for Chroma, 79 × 55 for Monochromatic, and 630 × 330 for Diverse synthetic. The corresponding occupied counts are 435, 329, 435, 24, and 287. The control with the greatest span has substantial gaps between its lobes. [Full measurements and particle counts](measurements.json)

## Production mapping

1. Canonically sort the complete measurement records before equal-photo collection clustering. Each of the resulting palette swatches gets an integer quota from largest-remainder allocation of 24,000 particles by coverage. Its fitted sRGB hex is used for every particle in the group.
2. Subtract the weighted collection centroid from each Lab center. Assign all per-photo Lab centers to their nearest collection center using ΔE76. A source’s local weight is its within-photo coverage. Equal photo weighting follows because each full photo palette contributes unit mass before assignment.
3. Compute the coverage-weighted second moment of each group's Lab residual vectors about its collection center. Take the Cholesky factor of `1.4 × moment + f² I`, with `f = (6 + 6 × mean contrast + 8 × brightness SD + 0.08 × warmth SD) × (0.85 + 0.35 × cbrt(coverage))` in Lab units. Contrast and brightness are normalized to [0,1]. The positive floor keeps single-color and rank-deficient data finite. It also gives solid collections a small visible form.
4. Draw from a fixed seeded sequence per group. Choose a local source proportional to its coverage, place the particle at 1.22 times that source's offset from its collection center, and add a warped 3D sample scaled by 0.68 using the covariance factor. Most radial samples fill a bounded volume and 34% fall near a softly corrugated shell to accentuate edges and folds. Low-order cross terms bend the samples. Adjacent volumes may meet and overlap naturally.
5. Project the 3D field using a fixed oblique camera, tanh shear bounded by 8 Lab units, perspective bounded between 0.78 and 1.22, and gains of 8.2 px per projected unit horizontally and 5.8 vertically. Depth influences mark size, which also influences Canvas opacity. The shell, cross terms, 22% source displacement gain, camera and unequal gains are artistic transforms. Pixel distances in the artwork should be read as part of the composition.

The regularized moment measures dispersion between available centroids. The method omits within-cluster pixel variance and photographic content such as subjects and composition. Palette assignment, finite particle allocation, camera projection, compositing, and frame fitting can hide or abruptly change some distinctions. Identical measured profiles reproduce identical geometry, including different flat colors whose centered profiles and spread match. The automatic neutral substrate remains shared by preview and exports. A manual light/dark override could improve visibility of low-contrast swatches in a mixed palette. This phase retains the existing automatic choice for a consistent comparison. No scientific validation of aesthetic quality or visual uniqueness was performed.

## Performance and verification

Warm headless Chromium 156.0.8078.79 on AMD EPYC 9V74. Each cell is median generation / Canvas command submission in milliseconds from nine measurements after four warm-ups. Generation includes canonicalization, clustering, allocation, and placement. Measurements exclude decode, worker analysis, PNG encoding, and compositing.

| Profile | Ribbon | Weighted clusters | Interconnected | Covariance | Selected sculpture |
| --- | ---: | ---: | ---: | ---: | ---: |
| Afterglow | 4.6 / 12.1 | 4.8 / 10.9 | 4.7 / 10.5 | 4.8 / 10.4 | 5.5 / 11.8 |
| Blue Hour | 4.1 / 10.4 | 5.1 / 11.0 | 5.0 / 11.2 | 4.9 / 11.1 | 5.0 / 10.8 |
| Chroma | 4.2 / 11.6 | 5.5 / 11.1 | 5.3 / 10.3 | 5.6 / 12.0 | 4.9 / 10.8 |
| Monochromatic | 3.8 / 10.1 | 4.7 / 10.6 | 4.5 / 10.9 | 4.6 / 10.0 | 4.1 / 9.9 |
| Diverse synthetic | 4.2 / 10.4 | 4.7 / 10.6 | 4.4 / 10.4 | 4.4 / 10.8 | 4.5 / 10.6 |

Production Studio was also profiled on five reloads per collection from IndexedDB at 1,440 × 900 in the same Chromium environment. The capacity fixture adds 18 byte-identical copies of one Afterglow reference. Time is the median of the in-app generation and draw measures, in milliseconds.

| Production fixture | Generation | Canvas draw |
| --- | ---: | ---: |
| Afterglow · 6 | 23.6 | 15.7 |
| Blue Hour · 6 | 27.8 | 38.0 |
| Chroma · 6 | 20.9 | 29.8 |
| Afterglow capacity · 24 | 26.9 | 18.6 |

The first in-app generation and draw vary substantially across reloads and include cold execution. The warm harness repeatedly invokes the functions in the same page. Mobile hardware, other browsers, and PNG encoding latency were outside these timing runs.

The Node suite checks determinism, filename and order invariance, 24,000-particle allocation, palette-color fidelity, spatial sensitivity with equal coverage, and empty and monochromatic inputs. Chromium checks the production Analysis flow, Color Map interactions, saved names and photos, sample replacement, mobile layout, and artwork and poster exports. Repeated export bytes match in desktop and phone viewport sizes. Preview, artwork, and poster plate also match within Canvas rasterization tolerance when normalized and compared as pixels. Lint, standalone TypeScript, and production static export passed.

## Reproduce the contact sheets

Run from the repository root with Chromium available. The study bundles the production analyzer, renderer and exporter, the three experimental models, and the archived ribbon source from Git. Dependencies for the harness live outside the application.

```sh
npm install --prefix /tmp/chromatic-geometry esbuild playwright-core
python3 -m http.server 4174 --directory public
```

In a second terminal:

```sh
ESBUILD_MODULE=/tmp/chromatic-geometry/node_modules/esbuild/lib/main.js \
PLAYWRIGHT_MODULE=/tmp/chromatic-geometry/node_modules/playwright-core/index.mjs \
node docs/phase-5b-geometry/study.mjs
```
