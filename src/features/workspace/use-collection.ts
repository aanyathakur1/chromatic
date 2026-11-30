"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DecodedPhoto } from "@/browser/sample-collections";
import { decodePreview } from "@/browser/photo-preview";
import { MAX_PHOTOS, validateFile } from "@/domain/collection";

import type { AnalysisResponse } from "@/workers/protocol";

export type Photo = {
  id: string;
  file: File;
  url: string;
  preview: Blob;
  width: number;
  height: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
  result?: AnalysisResponse;
  resample?: boolean;
};

function makePhoto(decoded: DecodedPhoto): Photo {
  return { ...decoded, id: crypto.randomUUID(), url: URL.createObjectURL(decoded.preview) };
}

export function useCollection(limit = MAX_PHOTOS, limitLabel = "Collection") {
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

  const updatePhotos = useCallback((next: Photo[]) => {
    photosRef.current = next;
    setPhotos(next);
  }, []);

  const addFiles = useCallback(async (files: File[]) => {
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
        if (photosRef.current.length >= limit) {
          skipped = files.length - index;
          break;
        }
        const invalid = validateFile(file);
        if (invalid) {
          issues.push(`${file.name} — ${invalid}`);
        } else {
          try {
            const { preview, width, height, pixels } = await decodePreview(file);
            if (batch.signal.aborted) break;
            if (photosRef.current.length >= limit) {
              skipped = files.length - index;
              break;
            }
            const photo = makePhoto({ file, width, height, pixels, preview });
            updatePhotos([...photosRef.current, photo]);
          } catch (error) {
            issues.push(`${file.name} — ${error instanceof Error ? error.message : "Import failed."}`);
          }
        }
        setProgress({ done: index + 1, total: files.length });
      }
      if (skipped) issues.push(`${limitLabel} limit reached. ${skipped} ${skipped === 1 ? "file was" : "files were"} skipped.`);
      if (!batch.signal.aborted) setErrors(issues);
    } finally {
      if (batchRef.current === batch) batchRef.current = null;
      if (!batch.signal.aborted) setProgress(null);
    }
  }, [limit, limitLabel, updatePhotos]);

  const detachPhoto = useCallback((id: string) => {
    const photo = photosRef.current.find((item) => item.id === id);
    if (photo) updatePhotos(photosRef.current.filter((item) => item.id !== id));
    return photo;
  }, [updatePhotos]);

  const removePhoto = useCallback((id: string) => {
    const photo = detachPhoto(id);
    if (photo) URL.revokeObjectURL(photo.url);
  }, [detachPhoto]);

  const receivePhoto = useCallback((photo: Photo) => {
    if (photosRef.current.length >= limit) return false;
    updatePhotos([...photosRef.current, photo]);
    return true;
  }, [limit, updatePhotos]);

  const transferPhoto = useCallback((id: string, receive: (photo: Photo) => boolean) => {
    const photo = photosRef.current.find((item) => item.id === id);
    if (!photo || !receive(photo)) return false;
    detachPhoto(id);
    return true;
  }, [detachPhoto]);

  const clearCollection = useCallback(() => {
    batchRef.current?.abort();
    batchRef.current = null;
    for (const photo of photosRef.current) URL.revokeObjectURL(photo.url);
    updatePhotos([]);
    setProgress(null);
    setErrors([]);
  }, [updatePhotos]);

  const membershipSnapshot = useCallback(() => batchRef.current ? null :
    JSON.stringify(photosRef.current.map(({ id }) => id)), []);

  const replaceWithDecoded = useCallback((decoded: DecodedPhoto[]) => {
    const next = decoded.map(makePhoto);
    for (const { url } of photosRef.current) URL.revokeObjectURL(url);
    updatePhotos(next);
    setErrors([]);
  }, [updatePhotos]);

  const saveAnalysis = useCallback((result: AnalysisResponse, pixels?: Photo["pixels"]) => {
    if (!photosRef.current.some(({ id }) => id === result.id)) return;
    updatePhotos(photosRef.current.map((photo) => photo.id === result.id ? { ...photo, result, pixels: pixels ?? photo.pixels, resample: !pixels && photo.resample } : photo));
  }, [updatePhotos]);

  const retryAnalysis = useCallback((id?: string) => {
    updatePhotos(photosRef.current.map((photo) =>
      (id === undefined || id === photo.id) && photo.result && "error" in photo.result ? { ...photo, result: undefined } : photo));
  }, [updatePhotos]);

  return useMemo(() => ({
    restorePhotos: updatePhotos, photos, errors, progress, addFiles, removePhoto, receivePhoto,
    transferPhoto, clearCollection, saveAnalysis, retryAnalysis, membershipSnapshot, replaceWithDecoded,
  }), [updatePhotos, photos, errors, progress, addFiles, removePhoto, receivePhoto, transferPhoto,
    clearCollection, saveAnalysis, retryAnalysis, membershipSnapshot, replaceWithDecoded]);
}
