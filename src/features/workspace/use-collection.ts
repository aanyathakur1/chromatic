"use client";

import { useEffect, useRef, useState } from "react";
import { decodePreview } from "@/browser/photo-preview";
import { MAX_PHOTOS, validateFile } from "@/domain/collection";

export type Photo = {
  id: string;
  file: File;
  url: string;
  width: number;
  height: number;
};

export function useCollection() {
  const photosRef = useRef<Photo[]>([]);
  const batchRef = useRef<AbortController | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => () => {
    batchRef.current?.abort();
    for (const photo of photosRef.current) URL.revokeObjectURL(photo.url);
    photosRef.current = [];
  }, []);

  function updatePhotos(next: Photo[]) {
    photosRef.current = next;
    setPhotos(next);
  }

  async function addFiles(files: File[]) {
    if (!files.length || batchRef.current) return;
    const batch = new AbortController();
    batchRef.current = batch;
    setErrors([]);
    setProgress({ done: 0, total: files.length });
    const issues: string[] = [];
    let skipped = 0;

    try {
      for (const [index, file] of files.entries()) {
        if (batch.signal.aborted) break;
        if (photosRef.current.length >= MAX_PHOTOS) {
          skipped = files.length - index;
          break;
        }
        const invalid = validateFile(file);
        if (invalid) {
          issues.push(`${file.name} — ${invalid}`);
        } else {
          try {
            const { preview, width, height } = await decodePreview(file);
            if (batch.signal.aborted) break;
            const photo = { id: crypto.randomUUID(), file, width, height, url: URL.createObjectURL(preview) };
            updatePhotos([...photosRef.current, photo]);
          } catch (error) {
            issues.push(`${file.name} — ${error instanceof Error ? error.message : "Import failed."}`);
          }
        }
        setProgress({ done: index + 1, total: files.length });
      }
      if (skipped) issues.push(`Collection limit reached. ${skipped} ${skipped === 1 ? "file was" : "files were"} skipped.`);
      if (!batch.signal.aborted) setErrors(issues);
    } finally {
      if (batchRef.current === batch) batchRef.current = null;
      if (!batch.signal.aborted) setProgress(null);
    }
  }

  function removePhoto(id: string) {
    const photo = photosRef.current.find((item) => item.id === id);
    if (!photo) return;
    URL.revokeObjectURL(photo.url);
    updatePhotos(photosRef.current.filter((item) => item.id !== id));
  }

  function clearCollection() {
    batchRef.current?.abort();
    batchRef.current = null;
    for (const photo of photosRef.current) URL.revokeObjectURL(photo.url);
    updatePhotos([]);
    setProgress(null);
    setErrors([]);
  }

  return { photos, errors, progress, addFiles, removePhoto, clearCollection };
}
