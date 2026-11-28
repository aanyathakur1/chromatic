import { analyzePixels } from "../domain/analysis";
import type { AnalysisRequest, AnalysisResponse } from "./protocol";

self.onmessage = ({ data }: MessageEvent<AnalysisRequest>) => {
  let response: AnalysisResponse;
  try {
    response = { id: data.id, analysis: analyzePixels(data.pixels) };
  } catch (error) {
    response = { id: data.id, error: error instanceof Error ? error.message : "Analysis failed." };
  }
  self.postMessage(response);
};
