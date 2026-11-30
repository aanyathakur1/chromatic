import { useRef, useState } from "react";
import type { PhotoAnalysis } from "@/domain/analysis";
import { share } from "./palette-strip";

type AnalyzedPhoto = { id: string; name: string; url: string; number: number; analysis: PhotoAnalysis };
const grid = [-100, -50, 0, 50, 100];
const plotHalfSize = 120;

function gridAt(center: number, scale: number) {
  if (scale === 1 && center === 0) return grid;
  const step = 50 / scale;
  const first = Math.ceil((center - plotHalfSize / scale) / step);
  const last = Math.floor((center + plotHalfSize / scale) / step);
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}
const zoomPadding = 28;

export function ColorScatter({ photos }: { photos: AnalyzedPhoto[] }) {
  const picker = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(false);
  const [photoId, setPhotoId] = useState("");
  const [activeKey, setActiveKey] = useState("");
  const [hoverKey, setHoverKey] = useState("");
  const selected = photos.find(({ id }) => id === photoId);
  const visible = selected ? [selected] : photos;
  const points = visible.flatMap((photo) =>
    photo.analysis.palette.map((swatch, i) => ({ ...swatch, key: `${photo.id}-${i}`, photo, i })))
    .sort((a, b) => b.proportion - a.proportion);
  const chosen = points.find(({ key }) => key === activeKey);
  const active = points.find(({ key }) => key === hoverKey) ?? chosen;
  const tabKey = chosen?.key ?? points[0]?.key;
  const coordinates = points.map(({ lab }) => lab);
  const aValues = coordinates.map(([, a]) => a);
  const bValues = coordinates.map(([, , b]) => b);
  const minA = Math.min(...aValues);
  const maxA = Math.max(...aValues);
  const minB = Math.min(...bValues);
  const maxB = Math.max(...bValues);
  const zoomed = zoom && points.length > 0;
  const centerA = zoomed ? (minA + maxA) / 2 : 0;
  const centerB = zoomed ? (minB + maxB) / 2 : 0;
  const scale = zoomed ? (plotHalfSize - zoomPadding) / Math.max(8, (maxA - minA) / 2, (maxB - minB) / 2) : 1;
  const x = (a: number) => 165 + (a - centerA) * scale;
  const y = (b: number) => 139 - (b - centerB) * scale;
  const ticksA = gridAt(centerA, scale);
  const ticksB = gridAt(centerB, scale);

  function selectPhoto(id: string, keepColor = false) {
    setPhotoId(id);
    setHoverKey("");
    if (!keepColor) setActiveKey("");
  }

  return (
    <figure className="scatter-sheet">
      <h3>Color Map</h3>
      <figcaption>The map shows how green or red and how blue or yellow each color is. A color’s position does not tell you how light or dark it is.</figcaption>
      <div className="scatter-photos" role="group" aria-label="Photograph view" ref={picker}>
        <button type="button" aria-pressed={!selected} onClick={() => selectPhoto("")}>All photographs</button>
        {photos.map(({ id, url, name, number }) =>
          <button type="button" key={id} aria-label={`Photograph ${number}`} title={name}
            aria-pressed={selected?.id === id} onClick={() => selectPhoto(id)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" loading="lazy" /><span>{number}</span>
          </button>)}
      </div>
      <div className="view-switch" role="group" aria-label="Color Map scale">
        <button type="button" aria-pressed={!zoomed} onClick={() => setZoom(false)}>Fixed scale</button>
        <button type="button" aria-pressed={zoomed} disabled={!points.length} onClick={() => setZoom(true)}>Zoom to colors</button>
      </div>
      <p className="mono scatter-scale" aria-live="polite">{zoomed
        ? `Zoomed to ${selected ? `photograph ${selected.number}` : "collection colors"} · ${(240 / scale).toFixed(1)} Lab units across`
        : "Fixed scale · 240 Lab units across"}</p>
      <svg viewBox="0 0 330 278" role="group" aria-label="Palette plot. Use arrow keys to move between dots.">
        <rect x="45" y="19" width="240" height="240" rx="1" className="scatter-frame" />
        {ticksA.map((tick) => <path key={tick} className={tick === 0 ? "scatter-origin" : "scatter-grid"}
          d={`M${x(tick)} 19v240`} aria-hidden="true" />)}
        {ticksB.map((tick) => <path key={tick} className={tick === 0 ? "scatter-origin" : "scatter-grid"}
          d={`M45 ${y(tick)}h240`} aria-hidden="true" />)}
        {points.map(({ lab: [, a, b], hex, proportion, key, photo, i }, index) => {
          const radius = Math.sqrt(proportion / visible.length) * 24;
          return (
            <g key={key} role="button" tabIndex={key === tabKey ? 0 : -1} aria-pressed={key === activeKey}
              aria-label={`Photograph ${photo.number}, color ${i + 1}, ${hex}, ${share(proportion)} coverage`}
              className="scatter-control"
              onPointerEnter={(event) => { if (event.pointerType === "mouse") setHoverKey(key); }}
              onPointerLeave={() => setHoverKey("")}
              onFocus={() => { setHoverKey(""); setActiveKey(key); }}
              onClick={() => { setHoverKey(""); setActiveKey(key); }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setHoverKey("");
                  setActiveKey(key);
                }
                const offset = ["ArrowUp", "ArrowLeft"].includes(event.key) ? -1
                  : ["ArrowDown", "ArrowRight"].includes(event.key) ? 1 : 0;
                if (offset) {
                  event.preventDefault();
                  const group = event.currentTarget;
                  group.parentElement?.querySelectorAll<SVGGElement>(".scatter-control")[
                    (index + offset + points.length) % points.length]?.focus();
                }
              }}>
              <circle cx={x(a)} cy={y(b)} r={Math.max(10, radius)} fill="transparent" />
              <circle cx={x(a)} cy={y(b)} r={radius} fill={hex} className="scatter-point" />
            </g>
          );
        })}
        {active && <circle cx={x(active.lab[1])} cy={y(active.lab[2])}
          r={Math.max(5, Math.sqrt(active.proportion / visible.length) * 24 + 2)}
          className="scatter-ring" aria-hidden="true" />}
        <text x="165" y="13" textAnchor="middle">More Yellow</text>
        <text x="165" y="275" textAnchor="middle">More Blue</text>
        <text x="41" y="143" textAnchor="end">Green</text>
        <text x="289" y="143">Red</text>
      </svg>
      <label className="analysis-field">Inspect a plotted color
        <select value={chosen?.key ?? ""} onChange={(event) => setActiveKey(event.currentTarget.value)}>
          <option value="">Choose a color</option>
          {points.map(({ key, photo, i, hex }) =>
            <option value={key} key={key}>{hex} · Photograph {photo.number} · Color {i + 1}</option>)}
        </select>
      </label>
      <div className="scatter-detail">
        {active && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={active.photo.url} alt={`Source photograph ${active.photo.number}`} />
        )}
        <div role="status">{active ? <>
          <strong className="mono"><i aria-hidden="true" style={{ background: active.hex }} />{active.hex}</strong>
          <span>Photograph {active.photo.number} · {share(active.proportion)} of photograph</span>
          <span>{share(active.proportion / photos.length)} collection weight</span>
          <small>{active.photo.name}</small>
        </> : "Choose a dot or use the color list to see its source and coverage."}</div>
      </div>
      {!selected && active && <button className="action action-secondary" type="button" onClick={() => {
        setActiveKey(active.key);
        selectPhoto(active.photo.id, true);
        picker.current?.querySelectorAll("button")[photos.indexOf(active.photo) + 1]?.focus();
      }}>Show source photograph</button>}
      <details className="scatter-technical">
        <summary>Color Map technical details</summary>
        <p>Dots plot measured CIELAB a* (green–red) and b* (blue–yellow) at equal scale. Chroma is distance from the origin. Dot area represents coverage in the current view. Each analyzed photograph contributes equally to the collection.</p>
        {active && <p className="mono">L* {active.lab[0].toFixed(1)} · a* {active.lab[1].toFixed(1)} · b* {active.lab[2].toFixed(1)}</p>}
      </details>
    </figure>
  );
}
