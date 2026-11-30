"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from "react";
import {
  COMPOSITION_MODES, DEFAULT_SEED, MODE_SETTINGS, OBJECTIVE_COMPONENTS, createCompositionObjective,
  GRID_COLUMNS, type CompositionMode, type ObjectiveScores, type OptimizationRequest, type OptimizationResult,
} from "@/domain/composition";
import {
  changeLayout, resetLayout, swapSlots, undoLayout, type CompositionHistory,
} from "@/domain/composition-layout";
import type { CompositionResponse } from "@/workers/composition.worker";
import { ASPECT_RATIOS, COMPOSITION_VIEWS, collectionPngName, type ComposeDisplay } from "@/domain/studio-preferences";
import { renderComposition } from "@/browser/composition-export";
import type { Photo } from "./use-collection";

const componentLabels = {
  transitions: "Color flow",
  balance: "Row and column balance",
  clustering: "Visual variety",
};
const componentHelp = {
  transitions: "How well neighboring colors and tones fit the chosen mode.",
  balance: "How evenly color and tone are spread across rows and columns.",
  clustering: "How well the layout spreads out very similar photos.",
};
const formatScore = (score: number) => score.toFixed(1);
type Comparison = { input: OptimizationRequest; result: OptimizationResult };

function CompositionScores({ current, result }: { current: ObjectiveScores | null; result?: OptimizationResult }) {
  return (
    <div className="compose-scores">
      <div className="compose-score-line">
        <div><span className="mono">Current</span><strong>{current ? formatScore(current.score) : "—"}</strong></div>
        {result && <div><span className="mono">Optimized</span><strong>{formatScore(result.after.score)}</strong></div>}
      </div>
      {result && <p>{result.improvement > 0
        ? `Gain of ${result.improvement < 0.05 ? "less than 0.1" : formatScore(result.improvement)} points.`
        : "The search kept the starting layout."}</p>}
      {current && <dl className="compose-breakdown">
        {OBJECTIVE_COMPONENTS.map((key) => {
          const before = formatScore(current.components[key]);
          const after = result ? formatScore(result.after.components[key]) : undefined;
          const direction = before === after ? "Steady" : Number(after) > Number(before) ? "Up" : "Down";
          return <div key={key}><dt>{componentLabels[key]}</dt>
            <dd>{after ? `${direction} · ${before} → ${after}` : before}</dd></div>;
        })}
      </dl>}
      {result && OBJECTIVE_COMPONENTS.some((key) => result.after.components[key] < result.before.components[key]) &&
        <p>The weighted gains exceeded the weighted losses, so the overall score rose.</p>}
      {result && <p className="mono">{result.iterations.toLocaleString("en-US")} swaps tried · {Math.round(result.runtimeMs)} ms in worker</p>}
      {current && <p>Scores measure how well the layout meets this mode’s goals for color and tone. Judge the look for yourself.</p>}
    </div>
  );
}

export function ComposeWorkspace({ photos, collectionName, history, setHistory, mode, setMode, display, setDisplay, releaseNotice, retryAnalysis }: {
  photos: Photo[];
  collectionName: string;
  history: CompositionHistory;
  setHistory: Dispatch<SetStateAction<CompositionHistory>>;
  mode: CompositionMode;
  setMode: (mode: CompositionMode) => void;
  display: ComposeDisplay;
  setDisplay: Dispatch<SetStateAction<ComposeDisplay>>;
  releaseNotice: string;
  retryAnalysis: () => void;
}) {
  const { order, locks } = history.layout;
  const [selection, setSelection] = useState<{ id: string; layout: typeof history.layout } | null>(null);
  const selected = selection?.layout === history.layout ? selection.id : null;
  const [dragOver, setDragOver] = useState<string | null>(null);
  const dragging = useRef<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  const gridsRef = useRef<HTMLDivElement>(null);
  const gridStart = useRef<HTMLButtonElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const optimizeButton = useRef<HTMLButtonElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState("");
  const [job, setJob] = useState<OptimizationRequest | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [proposalView, setProposalView] = useState<ComposeDisplay["view"]>("Compare");
  const [arrangement, setArrangement] = useState<"Original" | "Optimized">("Optimized");
  const [exporting, setExporting] = useState(false);
  const usable = useMemo(() => photos.flatMap(({ result }) => result && "analysis" in result ? [result.analysis] : []), [photos]);
  const byId = useMemo(() => new Map(photos.map((photo, i) => [photo.id, i])), [photos]);
  const evaluate = useMemo(() => photos.length > 0 && usable.length === photos.length
    ? createCompositionObjective(usable) : null, [photos.length, usable]);
  const currentOrder = useMemo(() => order.map((id) => byId.get(id)!), [order, byId]);
  const current = useMemo(() => evaluate?.(currentOrder, mode) ?? null, [evaluate, currentOrder, mode]);
  const input = useMemo<OptimizationRequest>(() => ({
    analyses: evaluate ? currentOrder.map((i) => usable[i]) : [],
    lockedSlots: locks.map(({ slot }) => slot), mode, seed: DEFAULT_SEED,
  }), [currentOrder, evaluate, locks, mode, usable]);
  const running = job === input;
  const result = comparison?.input === input ? comparison.result : undefined;
  const view = result ? proposalView : display.view;
  const optimized = result?.order.map((i) => order[i]);
  const selectedOrder = optimized && arrangement === "Optimized" && view !== "Edit" ? optimized : order;
  const locked = new Set(input.lockedSlots);
  const analysisFailed = photos.some(({ result }) => result && "error" in result);

  const canOptimize = Boolean(current) && order.length - locks.length >= 2;
  useEffect(() => {
    if (!canOptimize) return;
    try {
      const worker = new Worker(new URL("../../workers/composition.worker.ts", import.meta.url));
      workerRef.current = worker;
      worker.addEventListener("error", () => {
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      }, { once: true });
    } catch {
      // The click handler can retry startup and report the error.
    }
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [canOptimize]);

  useEffect(() => {
    if (!running) return;
    let worker: Worker | undefined;
    let active = true;
    let finished = false;
    const finish = (message: CompositionResponse) => {
      if (!active) return;
      finished = true;
      if ("result" in message) {
        setComparison({ input, result: message.result });
        setProposalView("Compare");
        setArrangement("Optimized");
        setNotice("Optimization finished. Compare the two arrangements before applying.");
      } else {
        setNotice(message.error);
      }
      setJob(null);
    };
    const stopWorker = () => {
      worker?.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
    try {
      worker = workerRef.current ?? new Worker(new URL("../../workers/composition.worker.ts", import.meta.url));
      workerRef.current = worker;
      worker.onmessage = ({ data }: MessageEvent<CompositionResponse>) => finish(data);
      worker.onerror = worker.onmessageerror = () => {
        stopWorker();
        finish({ error: "The optimization worker could not run. Try again." });
      };
      worker.postMessage(input);
    } catch {
      stopWorker();
      queueMicrotask(() => finish({ error: "The optimization worker could not start. Try again." }));
    }
    return () => {
      active = false;
      if (!finished) stopWorker();
      if (worker) {
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
      }
    };
  }, [input, running]);

  const hasPhotos = order.length > 0;
  useLayoutEffect(() => {
    const grids = gridsRef.current;
    if (!display.fit || !grids) return;
    const measure = () => {
      const top = grids.getBoundingClientRect().top + window.scrollY;
      grids.style.setProperty("--compose-grid-top", `${Math.ceil(top)}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(grids.parentElement!);
    measure();
    return () => observer.disconnect();
  }, [display.fit, hasPhotos, view, result]);

  function swap(source: string, destination: string) {
    const a = order.indexOf(source);
    const b = order.indexOf(destination);
    if (a < 0 || b < 0 || a === b || locked.has(a) || locked.has(b)) return;
    setHistory((previous) => previous.layout === history.layout ? swapSlots(previous, a, b) : previous);
    setSelection(null);
    setNotice(`Swapped positions ${a + 1} and ${b + 1}.`);
  }

  function toggleLock(slot: number) {
    const nextLocks = locked.has(slot) ? locks.filter((lock) => lock.slot !== slot) : [...locks, { slot, id: order[slot] }];
    setHistory((previous) => changeLayout(previous, { order, locks: nextLocks }));
    setSelection(null);
    setNotice(`Position ${slot + 1} ${locked.has(slot) ? "unlocked" : "locked"}.`);
  }

  async function exportPng() {
    const files = selectedOrder.map((id) => photos[byId.get(id)!].file);
    setExporting(true);
    try {
      const png = await renderComposition(files, display.aspect);
      const url = URL.createObjectURL(png);
      const link = document.createElement("a");
      link.href = url;
      link.download = collectionPngName(collectionName, "composition");
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setNotice("Composition PNG ready.");
    } catch {
      setNotice("The composition could not be exported. Try again.");
    } finally {
      setExporting(false);
    }
  }

  function sheet(ids: string[], label: string, editing = false) {
    return (
      <ol className="contact-sheet compose-sheet" aria-label={label}>
        {ids.map((id, slot) => {
          const { file, url } = photos[byId.get(id)!];
          const fixed = locked.has(slot);
          const editable = editing && !fixed;
          const lifted = selected === id;
          return (
            <li key={slot} className={editing && (dragOver === id || lifted) ? "compose-drop-target" : undefined}
              onDragOver={(event) => {
                if (!editable || !dragging.current || dragging.current === id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDragOver(id);
              }}
              onDragLeave={(event) => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                  setDragOver(null);
                }
              }}
              onDrop={(event) => {
                if (!editable || !dragging.current) return;
                event.preventDefault();
                swap(dragging.current, id);
                dragging.current = null;
                setDragOver(null);
              }}>
              <div className="photo-frame" data-locked={editing && fixed || undefined} draggable={editable || undefined} onDragStart={(event) => {
                if (!editable) return;
                dragging.current = id;
                event.dataTransfer.setData("text/plain", id);
                event.dataTransfer.effectAllowed = "move";
              }} onDragEnd={() => { dragging.current = null; setDragOver(null); }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={file.name} draggable={false} loading={display.fit || slot < 6 ? "eager" : "lazy"} />
              </div>
              {editing && <div className="compose-caption">
                <span className="mono" title={file.name}>{String(slot + 1).padStart(2, "0")}</span>
                <div>
                  <button type="button" aria-label={`${fixed ? "Unlock" : "Lock"} position ${slot + 1}, ${file.name}`}
                    aria-pressed={fixed} onClick={() => toggleLock(slot)}>{fixed ? "Locked" : "Lock"}</button>
                  <button type="button" disabled={!editable} aria-pressed={lifted}
                    aria-label={`${lifted ? "Cancel move from" : selected ? "Swap with" : "Move"} position ${slot + 1}, ${file.name}`}
                    onClick={() => {
                      if (lifted) { setSelection(null); setNotice("Move canceled."); }
                      else if (selected) swap(selected, id);
                      else {
                        setSelection({ id, layout: history.layout });
                        setNotice(`Position ${slot + 1} selected. Choose another unlocked position.`);
                      }
                    }}>{lifted ? "Cancel" : selected && editable ? "Swap" : "Move"}</button>
                </div>
              </div>}
            </li>
          );
        })}
      </ol>
    );
  }

  const [width, height] = ASPECT_RATIOS[display.aspect];
  const sheetStyle = {
    "--compose-aspect": width / height,
    "--compose-rows": Math.ceil(order.length / GRID_COLUMNS),
  } as CSSProperties;

  return (
    <section id="compose" aria-labelledby="compose-title">
      <div className="collection-heading compose-heading">
        <h2 id="compose-title">Compose</h2>
        <div className="compose-actions">
          <a className="action action-secondary" href="#collection">Manage photographs</a>
          <button className="action action-secondary compose-jump" type="button"
            onClick={() => panel.current?.focus()}>Controls</button>
        </div>
      </div>
      <p className="compose-notice" role="status">{running ? "Optimizing arrangement…" : notice || releaseNotice}</p>
      <div className="compose-layout">
        <div className="compose-canvas">
          <div className="compose-toolbar">
            <div className="view-switch" role="group" aria-label="Composition view">
              {COMPOSITION_VIEWS.map((name) => <button key={name} ref={name === "Edit" ? gridStart : undefined}
                type="button" aria-pressed={view === name} onClick={() => {
                  setDisplay((previous) => ({ ...previous, view: name }));
                  setProposalView(name);
                  setSelection(null);
                }}>{name}</button>)}
            </div>
            <div className="compose-select"><label htmlFor="compose-crop">Crop</label> <select id="compose-crop" value={display.aspect} onChange={(event) => {
              const aspect = event.currentTarget.value as ComposeDisplay["aspect"];
              setDisplay((previous) => ({ ...previous, aspect }));
            }}>
              <option value="1:1">Square (1:1)</option>
              <option value="3:4">Portrait (3:4)</option>
              <option value="4:3">Landscape (4:3)</option>
            </select></div>
            <label><input type="checkbox" checked={display.fit}
              onChange={(event) => {
                const fit = event.currentTarget.checked;
                setDisplay((previous) => ({ ...previous, fit }));
              }} /> Fit to screen</label>
          </div>
          {result && view !== "Edit" && <div className="compose-arrangement">
            <label htmlFor="compose-arrangement">{view === "Compare" ? "Export arrangement" : "Preview arrangement"}</label> <select id="compose-arrangement" value={arrangement}
              onChange={(event) => setArrangement(event.currentTarget.value as typeof arrangement)}>
              <option>Original</option>
              <option>Optimized</option>
            </select>
          </div>}
          {order.length > 0 ? (
            <div ref={gridsRef} className={`compose-grids ${display.fit ? "compose-fit" : ""} ${view === "Edit" ? "compose-edit" : ""}`} style={sheetStyle}>
              {view === "Compare" && optimized ? <div className="compose-pair">
                <section aria-label="Original composition"><h3>Original</h3>{sheet(order, "Original arrangement")}</section>
                <section aria-label="Optimized composition"><h3>Optimized</h3>{sheet(optimized, "Optimized arrangement")}</section>
              </div> : <>
                {view === "Compare" && <p>Optimize the arrangement to compare it with your current layout.</p>}
                {sheet(selectedOrder, "Current arrangement", view === "Edit")}
              </>}
            </div>
          ) : <p className="analysis-status">Add reference photographs in Collection to start composing.</p>}
        </div>
        <aside className="compose-panel" ref={panel} tabIndex={-1} aria-label="Composition controls">
          <fieldset>
            <legend className="mono">Composition mode</legend>
            {COMPOSITION_MODES.map((key) => <label className="compose-mode" key={key}>
              <input type="radio" name="composition-mode" checked={mode === key} onChange={() => {
                setMode(key); setJob(null); setComparison(null); setNotice("");
              }} />
              <span><strong>{MODE_SETTINGS[key].label}</strong><small>{MODE_SETTINGS[key].description}</small></span>
            </label>)}
          </fieldset>
          <CompositionScores current={current} result={result} />
          {photos.length > 0 && !current && (analysisFailed
            ? <p>Scoring needs Visual DNA for every photograph. <button className="action action-secondary" type="button"
                onClick={retryAnalysis}>Retry analysis</button></p>
            : <p>Analyzing photographs for composition scores…</p>)}
          {result ? <div className="compose-actions">
            <button className="action action-secondary compose-jump" type="button"
              onClick={() => gridStart.current?.focus()}>Review grid</button>
            <button className="action action-primary" type="button" onClick={() => {
              setHistory((previous) => previous.layout === history.layout
                ? changeLayout(previous, { order: result.order.map((i) => order[i]), locks }) : previous);
              setComparison(null);
              setNotice(result.improvement > 0 ? "Optimized arrangement applied." : "Starting arrangement kept.");
              requestAnimationFrame(() => (result.improvement > 0 ? undoButton : optimizeButton).current?.focus());
            }}>Accept arrangement</button>
            <button className="action action-secondary" type="button" onClick={() => {
              setComparison(null);
              setNotice("Optimization rejected.");
              requestAnimationFrame(() => optimizeButton.current?.focus());
            }}>Reject arrangement</button>
          </div> : <div className="compose-actions">
            <button ref={optimizeButton} className="action action-primary" type="button"
              disabled={running || !canOptimize} onClick={() => {
                setSelection(null); setNotice(""); setJob(input);
              }}>Optimize arrangement</button>
            {running && <button className="action action-secondary" type="button" onClick={() => {
              setJob(null);
              setNotice("Optimization canceled.");
              requestAnimationFrame(() => optimizeButton.current?.focus());
            }}>Cancel optimization</button>}
          </div>}
          {current && order.length - locks.length < 2 && <p>At least two unlocked photographs are needed to optimize.</p>}
          <div className="compose-actions">
            <button ref={undoButton} className="action action-secondary" type="button" disabled={Boolean(result) || !history.previous.length}
              onClick={() => { setHistory(undoLayout); setNotice("Previous layout restored."); }}>Undo</button>
            <button className="action action-secondary" type="button" disabled={Boolean(result) ||
              (!locks.length && photos.every(({ id }, i) => order[i] === id))}
              onClick={() => {
                setHistory((previous) => resetLayout(previous, photos.map(({ id }) => id)));
                setNotice("Collection order restored and positions unlocked.");
              }}>Reset layout</button>
          </div>
          <button className="action action-secondary" type="button" disabled={!order.length || exporting}
            onClick={() => void exportPng()}>{exporting ? "Exporting PNG…" : "Export composition as PNG"}</button>
          <p>Scoring uses color and tone from the full photograph, regardless of the displayed crop.</p>
          <details className="compose-method">
            <summary>Scoring methodology</summary>
            <p>The overall score is a weighted average of three scores on a 0–100 scale.</p>
            <dl className="compose-breakdown">{OBJECTIVE_COMPONENTS.map((key, index) => <div key={key}>
              <dt>{componentLabels[key]} · {Math.round(MODE_SETTINGS[mode].weights[index] * 100)}%</dt>
              <dd>{componentHelp[key]}</dd>
            </div>)}</dl>
            <p>Visual DNA combines Lab palette distances with brightness, saturation, light–dark contrast, and mean Lab b* (warmth). The grid uses occupied slots only. Balance compares each row and column’s average features with the sheet average.</p>
            <p>Dynamic aims for strong color and tone differences based on the collection’s pairwise distances. It uses the 90th percentile, capped at 0.75, and penalizes differences on either side of that target.</p>
            <p>The worker tries best-improvement swaps and a separate seeded annealing search from the current layout. It offers whichever layout scores highest, including the starting layout. The score measures how each arrangement fits the selected mode.</p>
          </details>
        </aside>
      </div>
    </section>
  );
}
