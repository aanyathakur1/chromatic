"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { formatBytes, MAX_PHOTOS } from "@/domain/collection";
import { useCollection, type Photo } from "./use-collection";
import { useWorkspaceStorage } from "./use-workspace-storage";
import { useAnalysis } from "./use-analysis";
import { collectionProfile } from "@/domain/analysis";
import { DEFAULT_WEIGHTS } from "@/domain/matching";
import type { AnalysisResponse } from "@/workers/protocol";
import { MatchWorkspace } from "./match-workspace";
import { ComposeWorkspace } from "./compose-workspace";
import { EMPTY_COMPOSITION, reconcileLayout } from "@/domain/composition-layout";
import { COMPOSITION_MODES, type CompositionMode } from "@/domain/composition";
import { DEFAULT_COMPOSE_DISPLAY, restoreComposeDisplay, restoreMatchPreset, type MatchPreference } from "@/domain/studio-preferences";
import { AnalysisWorkspace } from "./analysis-workspace";

import samples from "@/domain/sample-collections.json";
import { prepareSample, type SampleCollection } from "@/browser/sample-collections";

const sections = ["Collection", "Analysis", "Match", "Compose"];
const sectionId = (name: string) => name.toLowerCase();

function subscribeToHash(change: () => void) {
  window.addEventListener("hashchange", change);
  return () => window.removeEventListener("hashchange", change);
}

const ContactSheet = memo(function ContactSheet({ photos, compactPhotos, removePhoto }: {
  photos: Photo[];
  compactPhotos: boolean;
  removePhoto: (id: string) => void;
}) {
  return (
    <ul className={`contact-sheet collection-sheet${compactPhotos ? " photo-compact" : " photo-large"}`} aria-label="Photographic contact sheet">
      {photos.map(({ id, file, url, width, height }, index) => (
        <li key={id}>
          <div className="photo-frame">
            {/* Native images keep browser-local blob URLs out of the Next.js image pipeline. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={file.name} loading={index < 6 ? "eager" : "lazy"} />
            <button className="remove-photo" aria-label={`Remove ${file.name}`} type="button" onClick={() => removePhoto(id)}>×</button>
          </div>
          <div className="photo-caption">
            <span className="mono photo-dimensions">{String(index + 1).padStart(2, "0")} / {width} × {height}</span>
            <span className="photo-name" title={file.name}>{file.name}</span>
          </div>
        </li>
      ))}
    </ul>
  );
});

export function CollectionWorkspace() {
  const reference = useCollection();
  const { photos, errors, progress, addFiles, removePhoto, clearCollection, retryAnalysis } = reference;
  const candidates = useCollection(MAX_PHOTOS, "Candidate");
  const [collectionName, setCollectionName] = useState("");
  const [weights, setWeights] = useState(DEFAULT_WEIGHTS);
  const [matchPreset, setMatchPreset] = useState<MatchPreference>("Balanced");
  const [composeDisplay, setComposeDisplay] = useState(DEFAULT_COMPOSE_DISPLAY);
  const [detailedMatch, setDetailedMatch] = useState(false);
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [matchNotice, setMatchNotice] = useState("");
  const [analysisEnabled, setAnalysisEnabled] = useState(false);
  const activeSection = useSyncExternalStore(subscribeToHash, () => {
    const hash = window.location.hash;
    return sections.some((name) => hash === `#${sectionId(name)}`) ? hash : "#collection";
  }, () => "#collection");
  const enabled = analysisEnabled || activeSection === "#match" || activeSection === "#compose";
  const pending = enabled ? photos.find(({ result }) => !result) : undefined;
  const candidatePending = candidates.photos.find(({ result }) => !result);
  const { saveAnalysis: saveReference } = reference;
  const { saveAnalysis: saveCandidate } = candidates;
  const save = useCallback((result: AnalysisResponse, pixels?: Photo["pixels"]) => {
    saveReference(result, pixels);
    saveCandidate(result, pixels);
  }, [saveReference, saveCandidate]);
  useAnalysis(pending ?? candidatePending, save);
  const profile = useMemo(() => collectionProfile(photos.flatMap(({ result }) =>
    result && "analysis" in result ? [result.analysis] : [])), [photos]);
  const fileInput = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [compactPhotos, setCompactPhotos] = useState(false);
  const [composition, setComposition] = useState(EMPTY_COMPOSITION);
  const [mode, setMode] = useState<CompositionMode>("cohesive");
  const [releaseNotice, setReleaseNotice] = useState("");
  // Analysis can replace photo records without changing collection membership.
  const membership = JSON.stringify(photos.map(({ id }) => id));
  const [previousMembership, setPreviousMembership] = useState(membership);
  if (membership !== previousMembership) {
    const layout = reconcileLayout(composition.layout, photos.map(({ id }) => id));
    setPreviousMembership(membership);
    setComposition({ layout, previous: [] });
    if (layout.locks.length < composition.layout.locks.length) {
      setReleaseNotice("Collection changes released locks on removed photos or positions outside the grid.");
    }
  }
  const [confirmClear, setConfirmClear] = useState(false);
  const dataButton = useRef<HTMLButtonElement>(null);
  const cancelDataReset = useRef<HTMLButtonElement>(null);
  const { restorePhotos: restoreReference } = reference;
  const { restorePhotos: restoreCandidates } = candidates;
  const restoreWorkspace = useCallback<Parameters<typeof useWorkspaceStorage>[3]>((restored) => {
    restoreReference(restored.references);
    restoreCandidates(restored.candidates);
    const settings = restored.preferences;
    setAnalysisEnabled(Boolean(settings?.analysisEnabled || restored.hasStaleReferences));
    if (!settings) return;
    setMatchPreset(restoreMatchPreset(settings.weights, settings.matchPreset));
    setComposeDisplay(restoreComposeDisplay(settings.composeDisplay));
    setWeights(settings.weights);
    setCollectionName(settings.collectionName ?? "");
    setCompactPhotos(settings.compactPhotos ?? (settings.largePhotos === false));
    if (settings.composition) {
      const { mode, ...layout } = settings.composition;
      setComposition({ layout: reconcileLayout(layout, restored.references.map(({ id }) => id)), previous: [] });
      if (COMPOSITION_MODES.includes(mode)) setMode(mode);
    }
    setDetailedMatch(settings.detailedMatch);
    setWeightsOpen(settings.weightsOpen);
    if (!window.location.hash && settings.section !== "#collection") {
      window.history.replaceState(null, "", settings.section);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
  }, [restoreCandidates, restoreReference]);
  const preferences = useMemo(() => ({
    collectionName, weights, matchPreset, composeDisplay, analysisEnabled, compactPhotos, detailedMatch, weightsOpen, section: activeSection,
    composition: { ...composition.layout, mode },
  }), [collectionName, weights, matchPreset, composeDisplay, analysisEnabled, compactPhotos, detailedMatch, weightsOpen, activeSection, composition.layout, mode]);
  const { ready, status } = useWorkspaceStorage(photos, candidates.photos, preferences, restoreWorkspace);
  const [confirmAll, setConfirmAll] = useState(false);
  const [sampleToConfirm, setSampleToConfirm] = useState<SampleCollection | null>(null);
  const [sampleLoading, setSampleLoading] = useState("");
  const [sampleError, setSampleError] = useState("");
  const sampleRequest = useRef<AbortController | null>(null);
  useEffect(() => () => sampleRequest.current?.abort(), []);

  async function loadSample(sample: SampleCollection, confirmed = false) {
    if (sampleRequest.current) return;
    const referenceIds = reference.membershipSnapshot();
    const candidateIds = candidates.membershipSnapshot();
    if (referenceIds === null || candidateIds === null) return;
    if (!confirmed && (referenceIds !== "[]" || candidateIds !== "[]")) {
      setSampleToConfirm(sample);
      return;
    }

    const request = new AbortController();
    sampleRequest.current = request;
    setSampleToConfirm(null);
    setSampleLoading(sample.name);
    setSampleError("");
    try {
      const prepared = await prepareSample(sample, request.signal);
      if (reference.membershipSnapshot() !== referenceIds || candidates.membershipSnapshot() !== candidateIds) {
        throw new Error("The photo sets changed while preparing the sample. Try again.");
      }
      reference.replaceWithDecoded(prepared.references);
      candidates.replaceWithDecoded(prepared.candidates);
      setCollectionName(sample.name);
      setAnalysisEnabled(true);
      setComposition(EMPTY_COMPOSITION);
      setReleaseNotice("");
      setMatchNotice("");
      setConfirmClear(false);
      window.history.pushState(null, "", "#analysis");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      requestAnimationFrame(() => document.getElementById("analysis")?.focus());
    } catch (error) {
      if (!request.signal.aborted) setSampleError(error instanceof Error ? error.message : "Sample import failed.");
    } finally {
      sampleRequest.current = null;
      setSampleLoading("");
    }
  }

  function clearAllWorkspaceData() {
    sampleRequest.current?.abort();
    setSampleToConfirm(null);
    setSampleError("");
    clearCollection();
    candidates.clearCollection();
    setWeights(DEFAULT_WEIGHTS);
    setCollectionName("");
    setMatchPreset("Balanced");
    setComposeDisplay(DEFAULT_COMPOSE_DISPLAY);
    setAnalysisEnabled(false);
    setCompactPhotos(false);
    setComposition(EMPTY_COMPOSITION);
    setMode("cohesive");
    setReleaseNotice("");
    setDetailedMatch(false);
    setWeightsOpen(false);
    setMatchNotice("");
    setConfirmClear(false);
    setConfirmAll(false);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    requestAnimationFrame(() => dataButton.current?.focus());
  }

  const startAnalysis = useCallback(() => setAnalysisEnabled(true), []);
  const retryReference = useCallback(() => {
    setAnalysisEnabled(true);
    retryAnalysis();
  }, [retryAnalysis]);
  const { transferPhoto } = candidates;
  const { receivePhoto } = reference;
  const promote = useCallback((photo: Parameters<typeof receivePhoto>[0]) => {
    if (!transferPhoto(photo.id, receivePhoto)) {
      setMatchNotice("The reference collection is full.");
      return;
    }
    setAnalysisEnabled(true);
    setMatchNotice(`${photo.file.name} added to the reference collection.`);
  }, [receivePhoto, transferPhoto]);

  const canAdd = !progress && photos.length < MAX_PHOTOS;
  const totalBytes = photos.reduce((sum, photo) => sum + photo.file.size, 0);

  return (
    <main className="workspace">
      <div className="workspace-layout">
        <div className="workspace-rail">
          <nav className="workspace-index" aria-label="Studio sections">
            {sections.map((name) => {
              const href = `#${sectionId(name)}`;
              const current = activeSection === href;
              return <a className={`index-entry${current ? " current" : ""}`} href={href} key={name}
                onClick={() => { if (href === "#match" || activeSection === "#match") setAnalysisEnabled(true); }}
                aria-current={current ? "location" : undefined}>
                <span>{name}</span>
              </a>;
            })}
          </nav>
          <details className="workspace-data">
            <summary>Local data</summary>
            <p className="studio-session">Photos and analysis are stored locally in this browser on this device.</p>
            <button ref={dataButton} className="action action-secondary" type="button" disabled={!ready}
              onClick={() => {
                setConfirmAll(true);
                requestAnimationFrame(() => cancelDataReset.current?.focus());
              }}>Clear all workspace data</button>
          </details>
        </div>
        <div className="workspace-content">
          <p className={status.startsWith("Saving") ? "workspace-status sr-only" : "workspace-status"} role="status">{status}</p>
          {confirmAll && <div className="clear-confirm" role="group" aria-label="Confirm clearing all workspace data">
            <p>Delete all reference and candidate photos, analysis, and preferences stored on this device?</p>
            <button className="action action-primary" type="button" onClick={clearAllWorkspaceData}>Delete workspace data</button>
            <button ref={cancelDataReset} className="action action-secondary" type="button" onClick={() => {
              setConfirmAll(false);
              dataButton.current?.focus();
            }}>Cancel</button>
          </div>}
          <div hidden={!ready}>
            <section id="collection" hidden={activeSection !== "#collection"} aria-labelledby="collection-title">
              <div className="collection-heading">
                <h2 id="collection-title">Contact sheet</h2>
                <button ref={clearButton} className="action action-secondary" type="button" disabled={!photos.length && !progress}
                  onClick={() => setConfirmClear(true)}>Clear collection</button>
              </div>
              {confirmClear && (
                <div className="clear-confirm" role="group" aria-label="Confirm clearing the collection">
                  <p>Clear all reference photographs?</p>
                  <button className="action action-primary" type="button" onClick={() => {
                    clearCollection();
                    setConfirmClear(false);
                    requestAnimationFrame(() => addButton.current?.focus());
                  }}>Clear photos</button>
                  <button className="action action-secondary" type="button" onClick={() => {
                    setConfirmClear(false);
                    clearButton.current?.focus();
                  }}>Cancel</button>
                </div>
              )}
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                multiple hidden onChange={(event) => {
                  void addFiles(Array.from(event.currentTarget.files ?? []));
                  event.currentTarget.value = "";
                }} />
              <div className={`drop-zone${photos.length ? " has-photos" : ""}${dragging ? " drag-active" : ""}`}
                onDragEnter={(event) => {
                  if (!event.dataTransfer.types.includes("Files")) return;
                  event.preventDefault();
                  dragDepth.current++;
                  if (canAdd) setDragging(true);
                }}
                onDragOver={(event) => {
                  if (!event.dataTransfer.types.includes("Files")) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = canAdd ? "copy" : "none";
                }}
                onDragLeave={() => {
                  dragDepth.current = Math.max(0, dragDepth.current - 1);
                  if (!dragDepth.current) setDragging(false);
                }}
                onDrop={(event) => {
                  if (!event.dataTransfer.types.includes("Files")) return;
                  event.preventDefault();
                  dragDepth.current = 0;
                  setDragging(false);
                  if (canAdd) void addFiles(Array.from(event.dataTransfer.files));
                }}>
                <span className="drop-symbol" aria-hidden="true">+</span>
                <div className="drop-copy">
                  <h3>{photos.length === MAX_PHOTOS ? "Collection full" : "Drop photographs here"}</h3>
                  <p>JPEG, PNG, WebP · up to 15 MiB and 24 MP each</p>
                </div>
                <button ref={addButton} className="action action-primary" type="button" disabled={!canAdd} onClick={() => fileInput.current?.click()}>
                  Add photographs
                </button>
              </div>
              <p className="mono import-status" role="status">
                {progress ? `Importing photographs — ${progress.done} / ${progress.total} checked`
                  : photos.length ? `${photos.length} / ${MAX_PHOTOS} photographs · ${formatBytes(totalBytes)}`
                    : "Your contact sheet is empty"}
              </p>
              {errors.length > 0 && (
                <div className="import-errors" role="alert">
                  <strong>Some files couldn’t be added</strong>
                  <ul>{errors.map((error, i) => <li key={i}>{error}</li>)}</ul>
                </div>
              )}
              {photos.length > 0 && (
                <div className="collection-action">
                  <div className="view-switch" role="group" aria-label="Contact sheet size">
                    <button type="button" aria-pressed={compactPhotos} onClick={() => setCompactPhotos(true)}>Compact</button>
                    <button type="button" aria-pressed={!compactPhotos} onClick={() => setCompactPhotos(false)}>Large</button>
                  </div>
                  <a className="action action-primary" href="#analysis" onClick={() => setAnalysisEnabled(true)}>
                    {analysisEnabled ? "View analysis" : "Analyze collection"}
                  </a>
                </div>
              )}
              <details className="sample-studies" open={photos.length === 0 || undefined}>
                <summary>Sample collections</summary>
                <div className="sample-options">
                  {samples.map((sample) => <div key={sample.name}>
                    <button className="action action-secondary" type="button" onClick={() => void loadSample(sample)}
                      disabled={Boolean(progress || candidates.progress || sampleLoading)}>{sample.name}</button>
                    <p>{sample.description}</p>
                  </div>)}
                </div>
                <a className="mono" href="/samples/credits.html" target="_blank" rel="noreferrer">Photography credits <span className="sr-only">(opens in a new tab)</span></a>
              </details>
              {sampleToConfirm && <div className="clear-confirm" role="group" aria-label="Confirm sample replacement">
                <p>Replace your reference and candidate photos with {sampleToConfirm.name}?</p>
                <button className="action action-primary" type="button"
                  disabled={Boolean(progress || candidates.progress)}
                  onClick={() => void loadSample(sampleToConfirm, true)}>Replace with sample</button>
                <button className="action action-secondary" type="button" onClick={() => setSampleToConfirm(null)}>Cancel</button>
              </div>}
              {sampleLoading && <p role="status">Preparing {sampleLoading}…</p>}
              {sampleError && <p role="alert">{sampleError}</p>}
              {photos.length > 0 && <ContactSheet photos={photos} compactPhotos={compactPhotos} removePhoto={removePhoto} />}
            </section>
            <div hidden={activeSection !== "#analysis"}>
              <AnalysisWorkspace photos={photos} name={collectionName} setName={setCollectionName} enabled={enabled} pending={Boolean(pending)}
                start={startAnalysis} retry={retryAnalysis} />
            </div>
            <div hidden={activeSection !== "#match"}>
              <MatchWorkspace candidates={candidates} profile={profile} referenceCount={photos.length}
                referencePending={Boolean(pending || progress)} retryReference={retryReference} weights={weights} setWeights={setWeights} preset={matchPreset}
                setPreset={setMatchPreset} notice={matchNotice} detailedView={detailedMatch} setDetailedView={setDetailedMatch}
                weightsOpen={weightsOpen} setWeightsOpen={setWeightsOpen} promote={promote} />
            </div>
            {ready && activeSection === "#compose" && <ComposeWorkspace photos={photos} collectionName={collectionName} history={composition}
              setHistory={setComposition} mode={mode} setMode={setMode} display={composeDisplay} setDisplay={setComposeDisplay} releaseNotice={releaseNotice}
              retryAnalysis={retryAnalysis} />}
          </div>
        </div>
      </div>
    </main>
  );
}
