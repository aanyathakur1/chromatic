import { memo, useEffect, useMemo, useState } from "react";
import { METRICS, type Metric, type PhotoAnalysis } from "@/domain/analysis";
import { Palette, share } from "./palette-strip";
import { generateFingerprint, type Fingerprint } from "@/domain/fingerprint";
import { VisualFingerprint } from "./visual-fingerprint";
import { ColorScatter } from "./color-scatter";
import { MetricDistributions } from "./metric-distributions";
import type { Photo } from "./use-collection";

const labels: Record<Metric, string> = {
  brightness: "Brightness", saturation: "Saturation", contrast: "Light–dark contrast", warmth: "Warmth",
};

const signed = (value: number) => value.toFixed(1).replace(/^-0\.0$/, "0.0").replace(/^-/, "−");

function Methodology() {
  return (
    <section className="analysis-methods" aria-labelledby="methodology-title">
      <h3 id="methodology-title">Methodology</h3>
      <details>
        <summary>Sampling, transparency and Lab conversion</summary>
        <p>Canvas samples the whole image in sRGB at a maximum long edge of 128 pixels. Fully transparent samples are ignored. The remaining pixels are weighted by their alpha, α. The sRGB transfer curve is inverted before mapping linear RGB to XYZ and converting to CIELAB relative to the D65 white. Browser decoding and resampling can produce small differences, especially for fine detail and color profiles.</p>
      </details>
      <details>
        <summary>Brightness, saturation, contrast and warmth</summary>
        <p>The reading guides use descriptive thresholds for averages and population standard deviations. Brightness uses 35% and 65%, saturation 25% and 55%, and contrast 25% and 60% as low and high cutoffs. Warmth averages within ±5 b* read as near neutral and those beyond ±15 b* get a stronger directional description. A standard deviation of at most 8 percentage points, or 5 b* for warmth, reads as fairly consistent. At least 15 points, or 12 b*, reads as a wide spread. These are editorial heuristics.</p>
        <p>Brightness is the alpha-weighted mean L* divided by 100. Saturation is the alpha-weighted mean of (max RGB − min RGB) / max RGB on encoded sRGB, with black assigned zero. Contrast is (P90(L*) − P10(L*)) / 100, where each weighted percentile is the first L* at which cumulative alpha reaches its threshold. All three range from 0 to 100% in the display. Contrast can miss small highlight or shadow regions.</p>
        <p>Warmth is mean b* weighted by alpha, in raw Lab units. Negative values tend toward blue and positive values toward yellow. This proxy describes one color axis. It has no calibration in kelvin and carries no judgment of artistic quality.</p>
      </details>
      <details>
        <summary>Palette clustering and collection weighting</summary>
        <p>Visible samples of the same sRGB color are combined by alpha weight and sorted by RGB. Above 2,048 distinct colors, the palette uses representative colors from equal portions of cumulative alpha weight. Seeded, weighted K-means++ groups those colors by Euclidean Lab distance. Lloyd iterations update each of up to five centers to its weighted mean. Each swatch’s share is its fraction of sampled weight. Display colors are converted back to sRGB, clipped and rounded to bytes.</p>
        <p>The collection palette clusters the per-photo centers again. Each photograph contributes the same total weight, divided among its centers by coverage. Metric means and population standard deviations also weight each photograph equally. A single photograph has zero between-photo deviation. Small color regions can be missed, and the scatter omits L*, so points with different lightness can overlap.</p>
      </details>
    </section>
  );
}

export const AnalysisWorkspace = memo(function AnalysisWorkspace({ photos, name, setName, enabled, pending, start, retry }: {
  photos: Photo[];
  name: string;
  setName: (name: string) => void;
  enabled: boolean;
  pending: boolean;
  start: () => void;
  retry: () => void;
}) {
  const analyzed = useMemo(() => photos.flatMap(({ id, file, url, result }, index) =>
    result && "analysis" in result ? [{ id, name: file.name, url, number: index + 1, analysis: result.analysis }] : []), [photos]);
  const analyses = useMemo(() => analyzed.map(({ analysis }) => analysis), [analyzed]);
  const fingerprintInput = useMemo(() => JSON.stringify(analyses), [analyses]);
  const [generated, setGenerated] = useState<{ input: string; fingerprint: Fingerprint | null } | null>(null);
  useEffect(() => {
    if (fingerprintInput === "[]") return;
    let canceled = false;
    queueMicrotask(() => {
      if (canceled) return;
      const start = performance.now();
      const fingerprint = generateFingerprint(JSON.parse(fingerprintInput) as PhotoAnalysis[]);
      performance.measure("chromatic-fingerprint-generation", { start });
      setGenerated({ input: fingerprintInput, fingerprint });
    });
    return () => { canceled = true; };
  }, [fingerprintInput]);
  const fingerprint = generated?.input === fingerprintInput ? generated.fingerprint : null;
  const profile = fingerprint?.profile;
  const errors = photos.filter(({ result }) => result && "error" in result).length;

  return (
    <section id="analysis" className="analysis-workspace" aria-labelledby="analysis-title" tabIndex={-1}>
      <div className="collection-heading">
        <h2 id="analysis-title">Visual DNA</h2>
        <label className="analysis-field collection-name">
          Collection name
          <input value={name} maxLength={80} placeholder="Untitled collection"
            onChange={(event) => setName(event.currentTarget.value)} />
        </label>
      </div>
      <div className="analysis-status">
        <p role="status">
          {!photos.length ? "Add photographs to build a visual profile."
            : !enabled ? "Analyze the photographs in your contact sheet."
              : `${pending ? "Analyzing · " : ""}${analyses.length} of ${photos.length} photographs analyzed${errors ? ` · ${errors} unavailable` : ""}.`}
        </p>
        {!enabled && photos.length > 0 && <button className="action action-primary" type="button" onClick={start}>Analyze collection</button>}
        {errors > 0 && !pending && <button className="action action-secondary" type="button" onClick={retry}>Retry unavailable</button>}
      </div>
      {profile && fingerprint && <>
        <VisualFingerprint fingerprint={fingerprint} name={name} />
        <div className="analysis-figures">
          <div className="analysis-overview">
            <section className="collection-palette" aria-labelledby="palette-title">
              <h3 id="palette-title">Collection palette</h3>
              <Palette colors={profile.palette} large />
            </section>
            <MetricDistributions profile={profile} analyses={analyses} />
          </div>
          <ColorScatter photos={analyzed} />
        </div>
      </>}
      {enabled && photos.length > 0 && (
        <details className="analysis-photos">
          <summary>By photograph · {photos.length}</summary>
          <ul className="contact-sheet">
            {photos.map(({ id, file, url, result }) => (
              <li key={id}>
                <div className="photo-frame">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" loading="lazy" />
                </div>
                {result && "analysis" in result && <Palette colors={result.analysis.palette} />}
                <div className="photo-caption">
                  <span className="photo-name" title={file.name}>{file.name}</span>
                  {result && "analysis" in result ? <details className="photo-measurements">
                    <summary>Measurements</summary>
                    <dl>{METRICS.map((metric) => <div key={metric}>
                      <dt>{labels[metric]}</dt>
                      <dd>{metric === "warmth" ? `${signed(result.analysis.metrics[metric])} b*` : share(result.analysis.metrics[metric])}</dd>
                    </div>)}</dl>
                    <ul className="photo-colors mono">{result.analysis.palette.map(({ hex, proportion }, i) =>
                      <li key={i}>{hex} {share(proportion)}</li>)}</ul>
                  </details> : <span className={result ? "analysis-error" : "mono"}>{result ? result.error : "Pending"}</span>}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Methodology />
    </section>
  );
});
