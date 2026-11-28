import { decodePreview } from "./photo-preview";
import { MAX_PHOTOS, validateFile } from "@/domain/collection";

export type SampleCollection = {
  name: string;
  description: string;
  references: string[];
  candidates: string[];
};

export type DecodedPhoto = Awaited<ReturnType<typeof decodePreview>> & { file: File };

export async function prepareSample(sample: SampleCollection, signal: AbortSignal) {
  async function prepare(paths: string[]) {
    if (!paths.length || paths.length > MAX_PHOTOS) throw new Error("Invalid sample collection size.");
    const photos: DecodedPhoto[] = [];
    for (const path of paths) {
      signal.throwIfAborted();
      const response = await fetch(`/samples/${path}`, { signal });
      if (!response.ok) throw new Error("A sample photograph is unavailable.");
      const file = new File([await response.blob()], path.split("/").at(-1)!, { type: "image/jpeg" });
      const invalid = validateFile(file);
      if (invalid) throw new Error(invalid);
      photos.push({ file, ...await decodePreview(file) });
    }
    return photos;
  }
  const references = await prepare(sample.references);
  const candidates = await prepare(sample.candidates);
  signal.throwIfAborted();
  return { references, candidates };
}
