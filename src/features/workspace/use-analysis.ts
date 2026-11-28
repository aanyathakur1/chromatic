import { useEffect, useMemo, useRef } from "react";
import { collectionProfile } from "@/domain/analysis";
import type { AnalysisRequest, AnalysisResponse } from "@/workers/protocol";
import type { Photo } from "./use-collection";

export function useAnalysis(photos: Photo[], enabled: boolean, save: (result: AnalysisResponse) => void) {
  const workerRef = useRef<Worker | null>(null);
  const pending = enabled ? photos.find(({ result }) => !result) : undefined;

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
    function onResult(event: MessageEvent<AnalysisResponse>) {
      if (event.data.id !== id) return;
      finished = true;
      save(event.data);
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
    try {
      // Keep the source sample in memory for retry. Transfer ownership of the copy.
      const pixels = pending.pixels.slice();
      const request: AnalysisRequest = { id, pixels };
      worker.postMessage(request, [pixels.buffer]);
    } catch {
      onError();
    }
    return () => {
      worker.removeEventListener("message", onResult);
      worker.removeEventListener("error", onError);
      worker.removeEventListener("messageerror", onError);
      if (!finished && workerRef.current === worker) {
        worker.terminate();
        workerRef.current = null;
      }
    };
  }, [pending, save]);

  const profile = useMemo(() => collectionProfile(photos.flatMap(({ result }) =>
    result && "analysis" in result ? [result.analysis] : [])), [photos]);

  return { profile, pending: Boolean(pending) };
}
