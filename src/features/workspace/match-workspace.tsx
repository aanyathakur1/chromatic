import { memo, useMemo, useRef } from "react";
import type { CollectionProfile } from "@/domain/analysis";
import { MAX_PHOTOS } from "@/domain/collection";
import {
  COMPONENTS, DEFAULT_WEIGHTS, compareProfile, normalizeWeights, rankCandidates, type ComponentValues,
} from "@/domain/matching";
import { MATCH_PRESETS, PRESET_NAMES, type MatchPreference } from "@/domain/studio-preferences";
import { Palette } from "./palette-strip";
import type { Photo, useCollection } from "./use-collection";

const labels = {
  color: "Color similarity",
  distribution: "Color proportions",
  brightness: "Brightness",
  saturation: "Saturation",
  contrast: "Light–dark contrast",
  warmth: "Warmth",
};

const metricHelp = {
  color: "How similar the main colors are.",
  distribution: "How closely the amounts of each color match.",
  brightness: "How light or dark the photo is on average.",
  saturation: "How vivid or muted the colors are.",
  contrast: "How far apart the lighter and darker tones are.",
  warmth: "How much the colors lean toward blue or yellow. This is a color proxy. Physical color temperature is measured separately in kelvin.",
};

const displayScore = (value: number) => value.toFixed(1);

function WeightControls({ weights, setWeights, preset, setPreset }: {
  weights: ComponentValues;
  setWeights: (weights: ComponentValues) => void;
  preset: MatchPreference;
  setPreset: (preset: MatchPreference) => void;
}) {
  const normalized = normalizeWeights(weights);
  return (
    <fieldset className="match-weights">
      <legend>What matters to you</legend>
      <div className="match-preset"><label htmlFor="match-preset">Preset</label>
        <select id="match-preset" value={preset} onChange={(event) => {
          const name = event.currentTarget.value as keyof typeof MATCH_PRESETS;
          setPreset(name);
          setWeights(MATCH_PRESETS[name]);
        }}>
          {PRESET_NAMES.map((name) => <option key={name}>{name}</option>)}
          <option disabled>Custom</option>
        </select>
      </div>
      <p>Raise a slider to give that metric more influence. The shares adjust to total 100%. All zeros use Balanced.</p>
      <div className="match-sliders">
        {COMPONENTS.map((key) => (
          <label key={key}>
            <span>{labels[key]}</span>
            <span className="mono">{(normalized[key] * 100).toFixed(1)}%</span>
            <input type="range" min="0" max="100" value={weights[key]}
              aria-describedby={`match-help-${key}`} aria-valuetext={`${weights[key]} relative weight, ${(normalized[key] * 100).toFixed(1)} percent share`}
              onChange={(event) => {
                setPreset("Custom");
                setWeights({ ...weights, [key]: event.currentTarget.valueAsNumber });
              }} />
          </label>
        ))}
      </div>
      <button className="action action-secondary" type="button" onClick={() => { setPreset("Balanced"); setWeights(DEFAULT_WEIGHTS); }}>
        Reset weights
      </button>
      <details className="match-metric-help">
        <summary>What each metric measures</summary>
        <dl>{COMPONENTS.map((key) => <div key={key}><dt>{labels[key]}</dt>
          <dd id={`match-help-${key}`}>{metricHelp[key]}</dd></div>)}</dl>
      </details>
      <details className="match-metric-help">
        <summary>Scoring methodology</summary>
        <p>Color similarity uses the average of both coverage-weighted nearest-color distances in Lab (ΔE76). Color proportions use sliced Wasserstein-1 distance over 13 Lab directions, comparing cumulative color shares.</p>
        <p>The four other distances are absolute differences from the reference averages. Each score is 100 × (1 − distance / scale), clipped at zero. The scales for color and proportions are 60 and 30. The other scales use twice the reference population standard deviation, with minimums of 0.35 for brightness, 0.45 for saturation, 0.35 for contrast, and 60 Lab b* units for warmth.</p>
        <p>The overall score is the weighted average of the six components.</p>
      </details>
    </fieldset>
  );
}

function Explanation({ components }: { components: ComponentValues }) {
  const ordered = [...COMPONENTS].sort((a, b) => components[b] - components[a]);
  const strongest = ordered[0];
  const weakest = ordered[ordered.length - 1];
  return (
    <>
      <p>{displayScore(components[strongest]) === displayScore(components[weakest])
        ? `All six metrics score ${displayScore(components[strongest])}.`
        : `Closest alignment is ${labels[strongest].toLowerCase()} (${displayScore(components[strongest])}). The largest difference is in ${labels[weakest].toLowerCase()} (${displayScore(components[weakest])}).`}</p>
      <div className="match-breakdown" aria-label="Component scores">
        <dl>{COMPONENTS.map((key) => <div key={key}><dt>{labels[key]}</dt>
          <dd className="mono">{displayScore(components[key])}</dd></div>)}</dl>
      </div>
    </>
  );
}

export const MatchWorkspace = memo(function MatchWorkspace({ candidates, profile, referenceCount, referencePending, retryReference, weights, setWeights, preset, setPreset, notice, promote, detailedView, setDetailedView, weightsOpen, setWeightsOpen }: {
  candidates: ReturnType<typeof useCollection>;
  profile: CollectionProfile | null;
  referenceCount: number;
  referencePending: boolean;
  retryReference: () => void;
  weights: ComponentValues;
  setWeights: (weights: ComponentValues) => void;
  preset: MatchPreference;
  setPreset: (preset: MatchPreference) => void;
  notice: string;
  detailedView: boolean;
  setDetailedView: (value: boolean) => void;
  weightsOpen: boolean;
  setWeightsOpen: (value: boolean) => void;
  promote: (photo: Photo) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const comparisons = useMemo(() => candidates.photos.map((photo) => ({
    photo,
    components: profile && photo.result && "analysis" in photo.result ? compareProfile(photo.result.analysis, profile) : null,
  })), [candidates.photos, profile]);
  const ranked = useMemo(() => rankCandidates(comparisons, weights), [comparisons, weights]);
  const full = referenceCount >= MAX_PHOTOS;

  return (
    <section id="match" className="match-workspace" aria-labelledby="match-title">
      <div className="collection-heading">
        <h2 id="match-title">Aesthetic match</h2>
      </div>
      <div className="match-setup">
        <section className="match-upload" aria-labelledby="match-upload-title">
          <h3 id="match-upload-title">Candidate photographs</h3>
          <p>JPEG, PNG, WebP · up to 15 MiB and 24 MP each</p>
          <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" multiple hidden
            onChange={(event) => {
              void candidates.addFiles(Array.from(event.currentTarget.files ?? []));
              event.currentTarget.value = "";
            }} />
          <button className="action action-primary" type="button" disabled={Boolean(candidates.progress) || candidates.photos.length >= MAX_PHOTOS}
            onClick={() => picker.current?.click()}>Add candidates</button>
          <p className="mono" role="status">{candidates.progress
            ? `Importing · ${candidates.progress.done} / ${candidates.progress.total} checked`
            : `${candidates.photos.length} / ${MAX_PHOTOS} candidates`}</p>
          {candidates.errors.length > 0 && <ul className="import-errors" role="alert">
            {candidates.errors.map((error, index) => <li key={index}>{error}</li>)}
          </ul>}
        </section>
      </div>
      <div className="match-body">
        <aside className="match-controls" aria-label="Match preferences">
          <section className="match-reference" aria-labelledby="match-reference-title">
            <h3 id="match-reference-title">Reference collection</h3>
            <p className="mono" role="status">{profile?.count ?? 0} of {referenceCount} analyzed{referencePending ? " · In progress" : ""}</p>
            {profile ? <Palette colors={profile.palette} /> : <p>
              {referencePending ? "Compatibility will appear once a reference photograph is analyzed."
                : referenceCount ? "No reference photographs could be analyzed." : "Add reference photographs in Collection to compare candidates."}
            </p>}
            {referenceCount > (profile?.count ?? 0) && !referencePending &&
              <button className="action action-secondary" type="button" onClick={retryReference}>Retry reference analysis</button>}
            {full && <p>The reference collection is full. Remove a reference photograph to add a candidate.</p>}
          </section>
          <button className="action action-secondary weights-toggle" type="button" aria-expanded={weightsOpen}
            aria-controls="metric-weight-panel" onClick={() => setWeightsOpen(!weightsOpen)}>What matters to you</button>
          <div id="metric-weight-panel" className={weightsOpen ? "weights-open" : ""}>
            <WeightControls weights={weights} setWeights={setWeights} preset={preset} setPreset={setPreset} />
          </div>
        </aside>
        <div className="match-results">
          <div className="match-results-heading">
            <div className="match-results-toolbar">
              <h3>Candidate ranking</h3>
              {ranked.length > 0 && <div className="view-switch" role="group" aria-label="Candidate view">
                <button type="button" aria-pressed={!detailedView} onClick={() => setDetailedView(false)}>Gallery</button>
                <button type="button" aria-pressed={detailedView} onClick={() => setDetailedView(true)}>Comparison</button>
              </div>}
            </div>
            <p>Scores show how closely each photo fits your references and weights. The studio groups scores into Close, Moderate, and Low as a browsing aid.</p>
          </div>
          <p className="match-notice" role="status">{notice}</p>
          {!ranked.length && <p>Add candidate photographs to start a comparison.</p>}
          <ol className={`match-ranking${detailedView ? " comparison-view" : ""}`}>
            {ranked.map(({ photo, components, score }, index) => {
              const analysis = photo.result && "analysis" in photo.result ? photo.result.analysis : null;
              const error = photo.result && "error" in photo.result ? photo.result.error : null;
              const shown = score === null ? null : displayScore(score);
              return (
                <li key={photo.id} className="match-result">
                  <div className="match-photo">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.url} alt="" loading="lazy" />
                  </div>
                  <div className="match-details">
                    {!detailedView && analysis && <div className="match-gallery-palette"><Palette colors={analysis.palette} /></div>}
                    <div className="match-result-heading">
                      <div>
                        {shown !== null && <p className="mono">Rank {index + 1}</p>}
                        <p className="photo-name" title={photo.file.name}>{photo.file.name}</p>
                      </div>
                      {shown !== null && <p className="match-score">
                        <strong>{shown}</strong>
                        <span className="mono">{Number(shown) >= 80 ? "Close match" : Number(shown) >= 60 ? "Moderate match" : "Low match"}</span>
                      </p>}
                    </div>
                    {error ? <p className="analysis-error">{error}</p> : !analysis
                      ? <p role="status">Candidate analysis pending.</p>
                      : !profile && <p>Awaiting an analyzed reference photograph.</p>}
                    {analysis && <details className="candidate-inspector" open={detailedView || undefined}>
                      <summary>Candidate details</summary>
                      <div className="candidate-analysis">
                        <div className="match-palettes">
                          <div><span className="mono">Candidate</span><Palette colors={analysis.palette} /></div>
                          {profile && <div><span className="mono">Reference</span><Palette colors={profile.palette} /></div>}
                        </div>
                        {components && <Explanation components={components} />}
                      </div>
                    </details>}
                    <div className="match-actions">
                      <button type="button" className="action action-primary" disabled={full}
                        aria-label={`Add ${photo.file.name} to collection`} onClick={() => promote(photo)}>Add to collection</button>
                      {error && <button type="button" className="action action-secondary"
                        onClick={() => candidates.retryAnalysis(photo.id)}>Retry analysis</button>}
                      <button type="button" className="action action-secondary" aria-label={`Remove candidate ${photo.file.name}`}
                        onClick={() => candidates.removePhoto(photo.id)}>Remove</button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
});
