# Phase 5B.1 Analysis refinement

The three approaches use the same analyzed reference photographs, proportional 24,000-particle allocation, Lab palette, and neutral background rule. Each image is a Chromium screenshot of the 1,200 × 520 artwork at the same scale.

| Collection | A · Organic flow field | B · Layered clusters | C · Continuous ribbons |
| --- | --- | --- | --- |
| Afterglow | [Flow](afterglow-flow.png) | [Clusters](afterglow-clusters.png) | [Ribbons](afterglow-ribbons.png) |
| Blue Hour | [Flow](blue-hour-flow.png) | [Clusters](blue-hour-clusters.png) | [Ribbons](blue-hour-ribbons.png) |
| Chroma | [Flow](chroma-flow.png) | [Clusters](chroma-clusters.png) | [Ribbons](chroma-ribbons.png) |

A advects asymmetric seed ribbons through a smooth vector field. It forms a strong leading edge and trailing plume, with warm and mixed collections settling into similar silhouettes. B layers projected radial folds around relatively spaced Lab centers. It shows clear volume. Dominant swatches can read as detached masses, particularly in Blue Hour.

C uses a continuous, tapered cross-section with denser fibers. It preserves swatch allocation, gives smaller color regions visible edges, and makes the overall shape respond to warmth and tonal spread. Afterglow has a deep fold and an upturned right edge, Blue Hour has a raised crest and long descending tail, and Chroma forms a broad S-curve with separate color layers. This approach was selected for coherence across the plate, readable structural differences between collections, and lower median generation time. The color weights and coordinates are reproducible. The visual comparison is editorial.

| Collection | A generation / draw | B generation / draw | C generation / draw |
| --- | ---: | ---: | ---: |
| Afterglow | 17.9 / 12.9 ms | 5.5 / 11.2 ms | 4.5 / 11.5 ms |
| Blue Hour | 16.9 / 10.6 ms | 4.6 / 10.8 ms | 3.9 / 10.3 ms |
| Chroma | 17.6 / 10.8 ms | 4.8 / 11.1 ms | 4.1 / 10.5 ms |

Medians of seven runs after two warm-up runs in headless Chromium 156 on AMD EPYC 9V74. Generation includes canonicalization, clustering, allocation and particle placement. Drawing measures Canvas 2D command submission and excludes browser compositing, PNG encoding and image analysis. The warm harness measurements are specific to this host.

The [flow-field patch](flow.patch) and [cluster patch](clusters.patch) reproduce the experimental geometry. Apply one patch at a time from the repository root in a disposable checkout, then load a sample collection and open Analysis. The checked-in renderer produces the ribbon study.

## Production screenshots

Desktop captures use Chroma at 1440 × 900. The phone capture is 390 CSS pixels wide.

| Section | Phase 5B baseline (`8567b68`) | Phase 5B.1 |
| --- | --- | --- |
| Analysis | [Before](before-analysis.png) | [After](after-analysis.png) |
| Color Map | [Before](before-color-map.png) | [After](after-color-map.png) |
| Light & tone | [Before](before-light-and-tone.png) | [After](after-light-and-tone.png) |
| Visual Fingerprint | [Before](before-fingerprint.png) | [After](after-fingerprint.png) |

[Mobile Analysis](after-analysis-mobile.png) · [Editorial poster proof](after-poster-proof.png)

[Production verification and reload timings](../../PROJECT.md#phase-5b1-verification)
