import { optimizeComposition, type OptimizationRequest, type OptimizationResult } from "../domain/composition";

export type CompositionResponse = { result: OptimizationResult } | { error: string };

self.onmessage = ({ data }: MessageEvent<OptimizationRequest>) => {
  let response: CompositionResponse;
  try {
    response = { result: optimizeComposition(data) };
  } catch {
    response = { error: "Optimization failed. Try again." };
  }
  self.postMessage(response);
};
