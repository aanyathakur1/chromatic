import { useEffect, useRef } from "react";
import type { AnalysisRequest, AnalysisResponse } from "@/workers/protocol";
import { sampleOriginal } from "@/browser/photo-preview";
import type { Photo } from "./use-collection";

export function useAnalysis(pending: Photo | undefined, save: (result: AnalysisResponse, pixels?: Photo["pixels"]) => void) {
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => () => {
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);

  useEffect(() => {
    if (!pending) return;
    let worker: Worker;
    try {
      worker = workerRef.current ?? new Worker(new URL("../../workers/analysis.worker.ts", import.meta.url), { type: "module" });
      workerRef.current = worker;
    } catch {
      save({ id: pending.id, error: "The analysis worker could not start." });
      return;
    }

    const { id } = pending;
    let finished = false;
    let disposed = false;
    let refreshed: Photo["pixels"] | undefined;
    function onResult(event: MessageEvent<AnalysisResponse>) {
      if (finished || event.data.id !== id) return;
      finished = true;
      save(event.data, refreshed);
    }
    function onError() {
      finished = true;
      worker.terminate();
      workerRef.current = null;
      save({ id, error: "The analysis worker stopped. Try again." });
    }
    worker.addEventListener("message", onResult);
    worker.addEventListener("error", onError);
    worker.addEventListener("messageerror", onError);
    async function analyze(photo: Photo) {
      try {
        if (photo.resample) refreshed = await sampleOriginal(photo.file);
      } catch {
        if (!disposed && !finished) {
          finished = true;
          save({ id, error: "The stored original could not be sampled. Try again." });
        }
        return;
      }
      if (disposed || finished) return;
      try {
        // Keep the source sample in memory for retry. Transfer only the copy.
        const pixels = (refreshed ?? photo.pixels).slice();
        const request: AnalysisRequest = { id, pixels };
        worker.postMessage(request, [pixels.buffer]);
      } catch {
        onError();
      }
    }
    void analyze(pending);
    return () => {
      disposed = true;
      worker.removeEventListener("message", onResult);
      worker.removeEventListener("error", onError);
      worker.removeEventListener("messageerror", onError);
      if (!finished && workerRef.current === worker) {
        worker.terminate();
        workerRef.current = null;
      }
    };
  }, [pending, save]);
}
