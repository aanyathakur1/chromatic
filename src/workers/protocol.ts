import type { PhotoAnalysis } from "../domain/analysis";

export type AnalysisRequest = { id: string; pixels: Uint8ClampedArray<ArrayBuffer> };
export type AnalysisResponse = { id: string } & ({ analysis: PhotoAnalysis } | { error: string });
