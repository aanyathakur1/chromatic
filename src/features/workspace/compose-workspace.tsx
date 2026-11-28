"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  COMPOSITION_MODES, DEFAULT_SEED, MODE_SETTINGS, OBJECTIVE_COMPONENTS, createCompositionObjective,
  type CompositionMode, type ObjectiveScores, type OptimizationRequest, type OptimizationResult,
} from "@/domain/composition";
import {
  changeLayout, resetLayout, swapSlots, undoLayout, type CompositionHistory,
} from "@/domain/composition-layout";
import type { CompositionResponse } from "@/workers/composition.worker";
import type { Photo } from "./use-collection";

const componentLabels = {
  transitions: "Neighbor transitions",
  balance: "Row and column balance",
  clustering: "Separation of similar photos",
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
      {result && (
        <>
          <p>{result.improvement > 0
            ? `Gain of ${result.improvement < 0.05 ? "less than 0.1" : formatScore(result.improvement)} points.`
            : "The search kept the starting layout."}</p>
          <dl className="compose-breakdown">
            {OBJECTIVE_COMPONENTS.map((key) => {
              const before = formatScore(result.before.components[key]);
              const after = formatScore(result.after.components[key]);
              const direction = before === after ? "held steady" : Number(after) > Number(before) ? "improved" : "decreased";
              return <div key={key}><dt>{componentLabels[key]}</dt>
                <dd>{direction} · {before} → {after}</dd></div>;
            })}
          </dl>
          <p className="mono">{result.iterations.toLocaleString("en-US")} swaps tried · {Math.round(result.runtimeMs)} ms</p>
        </>
      )}
    </div>
  );
}

export function ComposeWorkspace({ photos, history, setHistory, mode, setMode, releaseNotice, retryAnalysis }: {
  photos: Photo[];
  history: CompositionHistory;
  setHistory: Dispatch<SetStateAction<CompositionHistory>>;
  mode: CompositionMode;
  setMode: (mode: CompositionMode) => void;
  releaseNotice: string;
  retryAnalysis: () => void;
}) {
  const { order, locks } = history.layout;
  const [selection, setSelection] = useState<{ id: string; layout: typeof history.layout } | null>(null);
  const selected = selection?.layout === history.layout ? selection.id : null;
  const [dragOver, setDragOver] = useState<string | null>(null);
  const dragging = useRef<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  const compareControl = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState("");
  const [job, setJob] = useState<OptimizationRequest | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [view, setView] = useState<"before" | "after">("after");
  const usable = useMemo(() => photos.flatMap(({ result }) => result && "analysis" in result ? [result.analysis] : []), [photos]);
  const byId = useMemo(() => new Map(photos.map((photo, i) => [photo.id, i])), [photos]);
  const evaluate = useMemo(() => photos.length > 0 && usable.length === photos.length
    ? createCompositionObjective(usable) : null, [photos.length, usable]);
  const currentOrder = useMemo(() => order.map((id) => byId.get(id)!), [order, byId]);
  const current = evaluate?.(currentOrder, mode) ?? null;
  const input = useMemo<OptimizationRequest>(() => ({
    analyses: evaluate ? currentOrder.map((i) => usable[i]) : [],
    lockedSlots: locks.map(({ slot }) => slot), mode, seed: DEFAULT_SEED,
  }), [currentOrder, evaluate, locks, mode, usable]);
  const running = job === input;
  const result = comparison?.input === input ? comparison.result : undefined;
  const preview = result && view === "after" ? result.order.map((i) => order[i]) : order;
  const locked = new Set(input.lockedSlots);
  const analysisFailed = photos.some(({ result }) => result && "error" in result);

  useEffect(() => {
    if (!running) return;
    let worker: Worker | undefined;
    let active = true;
    const finish = (message: CompositionResponse) => {
      if (!active) return;
      if ("result" in message) {
        setComparison({ input, result: message.result });
        setView("after");
        setNotice("Optimization finished. Compare the two arrangements before applying.");
      } else {
        setNotice(message.error);
      }
      setJob(null);
      worker?.terminate();
    };
    try {
      worker = new Worker(new URL("../../workers/composition.worker.ts", import.meta.url));
      worker.onmessage = ({ data }: MessageEvent<CompositionResponse>) => finish(data);
      worker.onerror = () => finish({ error: "The optimization worker could not run. Try again." });
      worker.postMessage(input);
    } catch {
      queueMicrotask(() => finish({ error: "The optimization worker could not start. Try again." }));
    }
    return () => {
      active = false;
      worker?.terminate();
    };
  }, [input, running]);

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
        <div>
          {result && <div className="view-switch compose-compare" role="group" aria-label="Compare arrangements">
            <button ref={compareControl} type="button" aria-pressed={view === "before"} onClick={() => setView("before")}>Before</button>
            <button type="button" aria-pressed={view === "after"} onClick={() => setView("after")}>After</button>
          </div>}
          {order.length > 0 ? (
            <ol className="contact-sheet compose-sheet" aria-label={result ? `${view === "before" ? "Before" : "After"} arrangement` : "Current arrangement"}>
              {preview.map((id, slot) => {
                const { file, url } = photos[byId.get(id)!];
                const fixed = locked.has(slot);
                const editable = !fixed && !result;
                const lifted = selected === id;
                return (
                  <li key={slot} className={dragOver === id || lifted ? "compose-drop-target" : undefined}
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
                    <div className="photo-frame" draggable={editable} onDragStart={(event) => {
                      dragging.current = id;
                      event.dataTransfer.setData("text/plain", id);
                      event.dataTransfer.effectAllowed = "move";
                    }} onDragEnd={() => { dragging.current = null; setDragOver(null); }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={file.name} draggable={false} loading={slot < 6 ? "eager" : "lazy"} />
                    </div>
                    <div className="compose-caption">
                      <span className="mono" title={file.name}>{String(slot + 1).padStart(2, "0")}</span>
                      <div>
                        <button type="button" aria-label={`${fixed ? "Unlock" : "Lock"} position ${slot + 1}, ${file.name}`}
                          disabled={Boolean(result)} onClick={() => toggleLock(slot)}>{fixed ? "Locked" : "Lock"}</button>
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
                    </div>
                  </li>
                );
              })}
            </ol>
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
              onClick={() => compareControl.current?.focus()}>Review grid</button>
            <button className="action action-primary" type="button" onClick={() => {
              setHistory((previous) => previous.layout === history.layout
                ? changeLayout(previous, { order: result.order.map((i) => order[i]), locks }) : previous);
              setComparison(null);
              setNotice(result.improvement > 0 ? "Optimized arrangement applied." : "Starting arrangement kept.");
            }}>Accept arrangement</button>
            <button className="action action-secondary" type="button" onClick={() => {
              setComparison(null); setNotice("Optimization rejected.");
            }}>Reject</button>
          </div> : <div className="compose-actions">
            <button className="action action-primary" type="button"
              disabled={running || !current || order.length - locks.length < 2} onClick={() => {
                setSelection(null); setNotice(""); setJob(input);
              }}>Optimize arrangement</button>
            {running && <button className="action action-secondary" type="button" onClick={() => {
              setJob(null); setNotice("Optimization canceled.");
            }}>Cancel optimization</button>}
          </div>}
          {current && order.length - locks.length < 2 && <p>At least two unlocked photographs are needed to optimize.</p>}
          <div className="compose-actions">
            <button className="action action-secondary" type="button" disabled={Boolean(result) || !history.previous.length}
              onClick={() => { setHistory(undoLayout); setNotice("Previous layout restored."); }}>Undo</button>
            <button className="action action-secondary" type="button" disabled={Boolean(result) ||
              (!locks.length && photos.every(({ id }, i) => order[i] === id))}
              onClick={() => {
                setHistory((previous) => resetLayout(previous, photos.map(({ id }) => id)));
                setNotice("Collection order restored and positions unlocked.");
              }}>Reset layout</button>
          </div>
          <details className="compose-method">
            <summary>Scoring methodology</summary>
            <p>Scores run from 0 to 100. The selected mode weights neighbor transitions, row and column balance, and the separation of similar photographs. Scores apply to this collection and mode.</p>
            <p>Visual DNA combines Lab palette distances with brightness, saturation, tonal contrast, and cool–warm. The grid uses occupied slots only. Balance compares each row and column’s average features with the sheet average.</p>
            <p>A seeded worker tests up to 5,000 unlocked swaps. Its temperature falls geometrically from 0.02 to 0.0002. The best layout seen, including the starting layout, is offered for review. This heuristic measures the selected preferences for the sheet.</p>
          </details>
        </aside>
      </div>
    </section>
  );
}
