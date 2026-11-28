import { useMemo, useRef } from "react";
import { SectionLabel } from "@/components/editorial";
import type { CollectionProfile } from "@/domain/analysis";
import { MAX_PHOTOS } from "@/domain/collection";
import {
  COMPONENTS, DEFAULT_WEIGHTS, compareProfile, normalizeWeights, rankCandidates, type ComponentValues,
} from "@/domain/matching";
import { Palette } from "./palette-strip";
import type { Photo, useCollection } from "./use-collection";

const labels = {
  color: "Color similarity",
  distribution: "Color distribution",
  brightness: "Brightness",
  saturation: "Saturation",
  contrast: "Tonal contrast",
  warmth: "Cool–warm",
};

const displayScore = (value: number) => value.toFixed(1);

function WeightControls({ weights, setWeights }: {
  weights: ComponentValues;
  setWeights: (weights: ComponentValues) => void;
}) {
  const normalized = normalizeWeights(weights);
  return (
    <fieldset className="match-weights">
      <legend>Metric weights</legend>
      <p>Adjust relative weight on a 0–100 scale. Shares are normalized automatically. All zeros use the defaults.</p>
      <div className="match-sliders">
        {COMPONENTS.map((key) => (
          <label key={key}>
            <span>{labels[key]}</span>
            <span className="mono">{(normalized[key] * 100).toFixed(1)}%</span>
            <input type="range" min="0" max="100" value={weights[key]}
              aria-valuetext={`${weights[key]} relative weight, ${(normalized[key] * 100).toFixed(1)} percent share`}
              onChange={(event) => setWeights({ ...weights, [key]: event.currentTarget.valueAsNumber })} />
          </label>
        ))}
      </div>
      <button className="action action-secondary" type="button" onClick={() => setWeights({ ...DEFAULT_WEIGHTS })}>
        Reset weights
      </button>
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
      <details className="match-breakdown">
        <summary>Component scores</summary>
        <dl>{COMPONENTS.map((key) => <div key={key}><dt>{labels[key]}</dt>
          <dd className="mono">{displayScore(components[key])}</dd></div>)}</dl>
      </details>
    </>
  );
}

export function MatchWorkspace({ candidates, profile, referenceCount, referencePending, retryReference, weights, setWeights, notice, promote }: {
  candidates: ReturnType<typeof useCollection>;
  profile: CollectionProfile | null;
  referenceCount: number;
  referencePending: boolean;
  retryReference: () => void;
  weights: ComponentValues;
  setWeights: (weights: ComponentValues) => void;
  notice: string;
  promote: (photo: Photo) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const comparisons = useMemo(() => candidates.photos.map((photo) => ({
    photo,
    components: profile && photo.result && "analysis" in photo.result ? compareProfile(photo.result.analysis, profile) : null,
  })), [candidates.photos, profile]);
  const ranked = rankCandidates(comparisons, weights);
  const full = referenceCount >= MAX_PHOTOS;

  return (
    <section id="match" className="match-workspace" aria-labelledby="match-title">
      <div className="collection-heading">
        <div><SectionLabel>03 / Match</SectionLabel><h2 id="match-title">Aesthetic match</h2></div>
      </div>
      <div className="match-setup">
        <section className="match-reference" aria-labelledby="match-reference-title">
          <h3 id="match-reference-title">Reference collection</h3>
          <p className="mono" role="status">{profile?.count ?? 0} of {referenceCount} analyzed{referencePending ? " · In progress" : ""}</p>
          {profile ? <Palette colors={profile.palette} large /> : <p>
            {referencePending ? "Compatibility will appear once a reference photograph is analyzed."
              : referenceCount ? "No reference photographs could be analyzed." : "Add reference photographs in Collection to compare candidates."}
          </p>}
          {referenceCount > (profile?.count ?? 0) && !referencePending &&
            <button className="action action-secondary" type="button" onClick={retryReference}>Retry reference analysis</button>}
          {full && <p>The reference collection is full. Remove a reference photograph to add a candidate.</p>}
        </section>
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
      <WeightControls weights={weights} setWeights={setWeights} />
      <div className="match-results-heading">
        <h3>Candidate ranking</h3>
        <p>Scores describe agreement with your references. Heuristic bands out of 100 are Close ≥ 80 · Moderate ≥ 60 · Low &lt; 60.</p>
      </div>
      <p className="match-notice" role="status">{notice}</p>
      {!ranked.length && <p>Add candidate photographs to start a comparison.</p>}
      <ol className="match-ranking">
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
                <div className="match-result-heading">
                  <div>
                    {shown !== null && <p className="mono">Rank {index + 1}</p>}
                    <h4>{photo.file.name}</h4>
                  </div>
                  {shown !== null && <p className="match-score">
                    <strong>{shown}</strong>
                    <span className="mono">{Number(shown) >= 80 ? "Close match" : Number(shown) >= 60 ? "Moderate match" : "Low match"}</span>
                  </p>}
                </div>
                {error ? <p className="analysis-error">{error}</p> : !analysis
                  ? <p role="status">Candidate analysis pending.</p>
                  : !profile && <p>Awaiting an analyzed reference photograph.</p>}
                {analysis && <div className="match-palettes">
                  <div><h5 className="mono">Candidate</h5><Palette colors={analysis.palette} /></div>
                  {profile && <div><h5 className="mono">Reference</h5><Palette colors={profile.palette} /></div>}
                </div>}
                {components && <Explanation components={components} />}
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
    </section>
  );
}
