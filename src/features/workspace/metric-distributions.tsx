import { METRICS, type CollectionProfile, type PhotoAnalysis } from "@/domain/analysis";
import { metricReading } from "@/domain/metric-reading";
import { share } from "./palette-strip";

const descriptions = {
  brightness: "How light or dark the photograph is overall.",
  saturation: "How vivid or muted its colors are.",
  contrast: "How far apart its darker and lighter tones are.",
  warmth: "Whether its colors lean more toward blue or yellow.",
};

const scales = {
  brightness: ["Brightness", "Dark", "Bright"],
  saturation: ["Saturation", "Muted", "Vivid"],
  contrast: ["Light–dark contrast", "Soft", "Dramatic"],
  warmth: ["Warmth", "Cool", "Warm"],
};

export function MetricDistributions({ profile, analyses }: { profile: CollectionProfile; analyses: PhotoAnalysis[] }) {
  return (
    <figure className="metric-sheet">
      <h3>Light &amp; tone</h3>
      <figcaption>Each line represents a photograph. The diamond shows the collection average.</figcaption>
      {METRICS.map((metric) => {
        const [label, low, high] = scales[metric];
        const warmth = metric === "warmth";
        const position = (value: number) => `${warmth ? (value + 110) / 2.2 : value * 100}%`;
        const average = profile.mean[metric];
        return (
          <div className="metric-row" key={metric}>
            <div className="metric-heading">
              <h4>{label}</h4>
              <span className="mono">Average {warmth ? average.toFixed(1) : share(average)}</span>
            </div>
            <div className={`metric-axis metric-axis-${metric}`} aria-hidden="true">
              {warmth && <i className="metric-neutral" />}
              {analyses.map(({ metrics }, i) => <i className="metric-tick" key={i} style={{ left: position(metrics[metric]) }} />)}
              <i className="metric-mean" style={{ left: position(average) }} />
            </div>
            <div className="metric-extents mono"><span>{low}</span><span>{high}</span></div>
            <p className="metric-reading">{metricReading(metric, profile)}</p>
            <p className="metric-reading">{descriptions[metric]}</p>
          </div>
        );
      })}
      <p className="warmth-help">Warmth describes a blue–yellow color tendency. Physical color temperature is measured separately in kelvin.</p>
      <details className="scatter-technical">
        <summary>Light &amp; tone technical details</summary>
        <p>Variation is the population standard deviation across equally weighted photographs.</p>
        <dl>{METRICS.map((metric) => <div key={metric}>
          <dt>{scales[metric][0]}</dt>
          <dd>{metric === "warmth"
            ? `Mean ${profile.mean.warmth.toFixed(1)} b* · SD ${profile.deviation.warmth.toFixed(1)} b*`
            : `SD ${(100 * profile.deviation[metric]).toFixed(1)} percentage points`}</dd>
        </div>)}</dl>
        <a href="#methodology-title">Read the measurement formulas</a>
      </details>
    </figure>
  );
}
