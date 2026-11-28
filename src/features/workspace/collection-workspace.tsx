"use client";

import { useRef, useState } from "react";
import { SectionLabel, SiteFooter } from "@/components/editorial";
import { formatBytes, MAX_PHOTOS } from "@/domain/collection";
import { useCollection } from "./use-collection";

const upcoming = [
  { number: "02", name: "Analysis", description: "Color, light, contrast, and a collection palette." },
  { number: "03", name: "Match", description: "Measure a candidate photograph against your collection." },
  { number: "04", name: "Compose", description: "Arrange your photographs and anchor selected positions." },
];

export function CollectionWorkspace() {
  const { photos, errors, progress, addFiles, removePhoto, clearCollection } = useCollection();
  const fileInput = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const canAdd = !progress && photos.length < MAX_PHOTOS;
  const totalBytes = photos.reduce((sum, photo) => sum + photo.file.size, 0);

  return (
    <main className="frame workspace">
      <div className="workspace-heading">
        <h1>STUDIO</h1>
        <p>Photographs stay in this browser session. Reloading clears the collection.</p>
      </div>
      <div className="workspace-layout">
        <aside className="workspace-index" aria-label="Studio sections">
          <p className="mono index-heading">Workspace</p>
          <a className="index-entry current" href="#collection" aria-current="location"><span>01 / Collection</span></a>
          {upcoming.map(({ number, name }) => (
            <a className="index-entry" href={`#${name.toLowerCase()}`} key={name}>
              <span>{number} / {name}</span><small>Upcoming</small>
            </a>
          ))}
        </aside>
        <div className="workspace-content">
          <section id="collection" aria-labelledby="collection-title">
            <div className="collection-heading">
              <div><SectionLabel>01 / Collection</SectionLabel><h2 id="collection-title">Contact sheet</h2></div>
              <button ref={clearButton} className="action action-secondary" type="button" disabled={!photos.length && !progress}
                onClick={() => setConfirmClear(true)}>Clear collection</button>
            </div>
            {confirmClear && (
              <div className="clear-confirm" role="group" aria-label="Confirm clearing the collection">
                <p>Clear all photos from this session?</p>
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
            <dl className="collection-meta mono" aria-label="Collection metadata">
              <div><dt>Photographs</dt><dd>{String(photos.length).padStart(2, "0")} / {MAX_PHOTOS}</dd></div>
              <div><dt>File size</dt><dd>{formatBytes(totalBytes)}</dd></div>
              <div><dt>Layout</dt><dd>3 columns</dd></div>
            </dl>
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              multiple hidden onChange={(event) => {
                void addFiles(Array.from(event.currentTarget.files ?? []));
                event.currentTarget.value = "";
              }} />
            <div className={`drop-zone${dragging ? " drag-active" : ""}`}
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
                : photos.length ? `${photos.length} ${photos.length === 1 ? "photograph" : "photographs"} in this session`
                  : "Your contact sheet is empty"}
            </p>
            {errors.length > 0 && (
              <div className="import-errors" role="alert">
                <strong>Some files couldn’t be added</strong>
                <ul>{errors.map((error, i) => <li key={i}>{error}</li>)}</ul>
              </div>
            )}
            {photos.length > 0 && (
              <ul className="contact-sheet" aria-label="Photographic contact sheet">
                {photos.map(({ id, file, url, width, height }, index) => (
                  <li key={id}>
                    <div className="photo-frame">
                      {/* Native images keep browser-local blob URLs out of the Next.js image pipeline. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={file.name} loading={index < 6 ? "eager" : "lazy"} />
                      <button className="remove-photo" aria-label={`Remove ${file.name}`} type="button" onClick={() => removePhoto(id)}>×</button>
                    </div>
                    <div className="photo-caption">
                      <span className="mono">{String(index + 1).padStart(2, "0")} / {width} × {height}</span>
                      <span className="photo-name" title={file.name}>{file.name}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <div className="upcoming-list">
            {upcoming.map(({ number, name, description }) => (
              <section id={name.toLowerCase()} className="upcoming-section" key={name} aria-labelledby={`title-${number}`}>
                <span className="mono">{number} /</span>
                <div><h2 id={`title-${number}`}>{name}</h2><p>{description}</p></div>
                <span className="mono upcoming-status">Upcoming</span>
              </section>
            ))}
          </div>
        </div>
      </div>
      <SiteFooter><span>Chromatic Studio</span><span>Local browser session</span></SiteFooter>
    </main>
  );
}
