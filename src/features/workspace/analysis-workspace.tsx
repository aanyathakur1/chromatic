import { memo, useEffect, useMemo, useRef, useState } from "react";
import { METRICS, type CollectionProfile, type Metric, type PhotoAnalysis } from "@/domain/analysis";
import { Palette, share } from "./palette-strip";
import { generateFingerprint, type Fingerprint } from "@/domain/fingerprint";
import { VisualFingerprint } from "./visual-fingerprint";
import type { Photo } from "./use-collection";

const labels: Record<Metric, string> = {
  brightness: "Brightness", saturation: "Saturation", contrast: "Light–dark contrast", warmth: "Warmth",
};

const signed = (value: number) => value.toFixed(1).replace(/^-0\.0$/, "0.0").replace(/^-/, "−");

function MetricDistributions({ profile, analyses }: { profile: CollectionProfile; analyses: PhotoAnalysis[] }) {
  return (
    <figure className="metric-sheet">
      <h3>Light & tone</h3>
      <figcaption>Each tick is a photograph. The cobalt marker shows the collection average. Variation describes how spread out the photographs are.</figcaption>
      {METRICS.map((metric) => {
        const warmth = metric === "warmth";
        const position = (value: number) => `${warmth ? (value + 110) / 2.2 : value * 100}%`;
        const format = (value: number) => warmth ? `${signed(value)} b*` : share(value);
        return (
          <div className="metric-row" key={metric}>
            <div className="metric-heading">
              <h4>{labels[metric]}</h4>
              <span className="mono">Average {format(profile.mean[metric])} · Variation {format(profile.deviation[metric])}</span>
            </div>
            {warmth && <p className="warmth-help">Warmth uses a blue–yellow color proxy. Physical color temperature is measured in kelvin.</p>}
            {metric === "contrast" && <p className="warmth-help">Shows how far apart the lighter and darker tones are.</p>}
            <div className="metric-axis" aria-hidden="true">
              {warmth && <i className="metric-neutral" />}
              {analyses.map(({ metrics }, i) => <i className="metric-tick" key={i} style={{ left: position(metrics[metric]) }} />)}
              <i className="metric-mean" style={{ left: position(profile.mean[metric]) }} />
            </div>
            <div className="metric-extents mono" aria-hidden="true">
              <span>{warmth ? "−110 · Blue" : "0%"}</span>
              <span>{warmth ? "Yellow · +110" : "100%"}</span>
            </div>
          </div>
        );
      })}
    </figure>
  );
}

const grid = [-100, -50, 0, 50, 100];

type AnalyzedPhoto = { id: string; name: string; analysis: PhotoAnalysis };

function ColorScatter({ photos }: { photos: AnalyzedPhoto[] }) {
  const viewSelect = useRef<HTMLSelectElement>(null);
  const [photoId, setPhotoId] = useState("");
  const [activeKey, setActiveKey] = useState("");
  const selected = photos.find(({ id }) => id === photoId);
  const visible = selected ? [selected] : photos;
  const points = visible.flatMap(({ id, name, analysis }) =>
    analysis.palette.map((swatch, i) => ({ ...swatch, key: `${id}-${i}`, id, name, i })))
    .sort((a, b) => b.proportion - a.proportion);
  const active = points.find(({ key }) => key === activeKey);

  return (
    <figure className="scatter-sheet">
      <span className="mono figure-index">Fig. 02</span>
      <h3>Color Map</h3>
      <figcaption>Each dot is a measured palette center from one photograph. The a* axis runs green to red and b* runs blue to yellow. Lightness is omitted.</figcaption>
      <label className="analysis-field">
        Photograph view
        <select ref={viewSelect} value={selected?.id ?? ""} onChange={(event) => {
          setPhotoId(event.currentTarget.value);
          setActiveKey("");
        }}>
          <option value="">Whole collection</option>
          {photos.map(({ id, name }, i) => <option key={id} value={id}>{i + 1} · {name}</option>)}
        </select>
      </label>
      <svg viewBox="0 0 330 310" role="group" aria-label="CIELAB palette clusters">
        <rect x="45" y="25" width="240" height="240" className="scatter-frame" />
        {grid.map((tick) => <g key={tick} className={tick === 0 ? "scatter-origin" : "scatter-grid"}>
          <path d={`M${165 + tick} 25v240 M45 ${145 - tick}h240`} />
          <text x={165 + tick} y="281" textAnchor="middle">{tick}</text>
          <text x="39" y={149 - tick} textAnchor="end">{tick}</text>
        </g>)}
        {points.map(({ lab: [, a, b], hex, proportion, key, name, i }) => (
          <g key={key} role="button" tabIndex={0} aria-pressed={key === activeKey}
            aria-label={`${name}, color ${i + 1}, ${hex}, ${share(proportion)} photo coverage`}
            className="scatter-control"
            onPointerEnter={() => setActiveKey(key)} onFocus={() => setActiveKey(key)}
            onClick={() => setActiveKey(key)} onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setActiveKey(key);
              }
            }}>
            <circle cx={165 + a} cy={145 - b} r={Math.max(10, Math.sqrt(proportion / visible.length) * 24)}
              fill="transparent" />
            <circle cx={165 + a} cy={145 - b} r={Math.sqrt(proportion / visible.length) * 24}
              fill={hex} className="scatter-point" />
          </g>
        ))}
        <text x="165" y="301" textAnchor="middle">Green ← a* → Red</text>
        <text transform="translate(12 145) rotate(-90)" textAnchor="middle">Blue ← b* → Yellow</text>
      </svg>
      <label className="analysis-field">Inspect a plotted color
        <select value={active?.key ?? ""} onChange={(event) => setActiveKey(event.currentTarget.value)}>
          <option value="">Choose a color</option>
          {points.map(({ key, name, i, hex }) => <option value={key} key={key}>{hex} · {name} · {i + 1}</option>)}
        </select>
      </label>
      <div className="scatter-detail" role="status">{active ? <>
        <strong className="mono">{active.hex}</strong> · {share(active.proportion)} of {active.name}
        {!selected && <> · {share(active.proportion / photos.length)} collection weight</>}
        <br /><span className="mono">L* {signed(active.lab[0])} · a* {signed(active.lab[1])} · b* {signed(active.lab[2])}</span>
      </> : "Choose a dot to see its coverage and source photograph."}</div>
      {!selected && active && <button className="action action-secondary" type="button"
        onClick={() => {
          setPhotoId(active.id);
          viewSelect.current?.focus();
        }}>Show source photograph</button>}

    </figure>
  );
}

function collectionInsight({ mean, deviation, count }: CollectionProfile) {
  const tone = mean.brightness < 0.35 ? "leans dark" : mean.brightness > 0.65 ? "leans bright" : "sits in the midtones";
  const saturation = mean.saturation < 0.25 ? "muted" : mean.saturation > 0.55 ? "vivid" : "moderately saturated";
  const warmth = mean.warmth < -5 ? "blue" : mean.warmth > 5 ? "yellow" : "neutral on the blue–yellow axis";
  const colorBias = Math.abs(mean.warmth) > 5 ? `leans toward ${warmth}` : `is ${warmth}`;
  const spread = deviation.brightness >= 0.15 ? "Brightness varies across the photographs." : "Brightness is fairly consistent across the photographs.";
  return `The average tone ${tone}. Color is ${saturation} and ${colorBias}.${count > 1 ? ` ${spread}` : ""}`;
}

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
        <p>Brightness is the alpha-weighted mean L* divided by 100. Saturation is the alpha-weighted mean of (max RGB − min RGB) / max RGB on encoded sRGB, with black assigned zero. Contrast is (P90(L*) − P10(L*)) / 100, where each weighted percentile is the first L* at which cumulative alpha reaches its threshold. All three range from 0 to 100% in the display. Contrast can miss small highlight or shadow regions.</p>
        <p>Warmth is mean b* weighted by alpha, in raw Lab units. Negative values tend toward blue and positive values toward yellow. This proxy describes one color axis. It has no calibration in kelvin and carries no judgment of artistic quality.</p>
      </details>
      <details>
        <summary>Palette clustering and collection weighting</summary>
        <p>Seeded, weighted K-means++ groups up to 2,048 representative pixels by Euclidean Lab distance. Lloyd iterations update each of up to five centers to its weighted mean. Each swatch’s share is its fraction of sampled weight. Display colors are converted back to sRGB, clipped and rounded to bytes.</p>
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
  const analyzed = useMemo(() => photos.flatMap(({ id, file, result }) =>
    result && "analysis" in result ? [{ id, name: file.name, analysis: result.analysis }] : []), [photos]);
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
              <p className="collection-insight">{collectionInsight(profile)}</p>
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
