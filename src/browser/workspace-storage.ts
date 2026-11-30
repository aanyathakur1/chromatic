import type { CompositionMode } from "@/domain/composition";
import type { CompositionLayout } from "@/domain/composition-layout";
import type { ComponentValues } from "@/domain/matching";
import type { ComposeDisplay, MatchPreference } from "@/domain/studio-preferences";
import type { Photo } from "@/features/workspace/use-collection";

// Bump the database version for store/record migrations. Bump the cache version
// whenever a saved analysis no longer matches the worker's result or algorithm.
const SCHEMA_VERSION = 2;
const ANALYSIS_VERSION = 2;
const PENDING_ANALYSIS_VERSION = 0;

export type WorkspacePreferences = {
  weights: ComponentValues;
  collectionName?: string;
  matchPreset?: MatchPreference;
  composeDisplay?: ComposeDisplay;
  analysisEnabled: boolean;
  largePhotos?: boolean; // Version 1 size preference
  compactPhotos?: boolean;
  composition?: CompositionLayout & { mode: CompositionMode };
  detailedMatch: boolean;
  weightsOpen: boolean;
  section: string;
};

type StoredPhoto = Omit<Photo, "url" | "resample"> & { analysisVersion: number };
type Manifest = {
  revision: number;
  references: string[];
  candidates: string[];
  preferences?: WorkspacePreferences;
};

const emptyManifest: Manifest = { revision: 0, references: [], candidates: [] };

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function committed(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("Local storage transaction aborted."));
  });
}

export async function openWorkspaceStorage() {
  const request = indexedDB.open("chromatic-studio", SCHEMA_VERSION);
  request.onupgradeneeded = (event) => {
    if (event.oldVersion === 0) {
      request.result.createObjectStore("workspace");
      request.result.createObjectStore("photos", { keyPath: "id" });
    }
  };
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Close other Studio tabs and reload to restore local storage."));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
  db.onversionchange = () => db.close();

  let manifest = emptyManifest;
  let saved = new Map<string, Photo>();

  async function restore() {
    const transaction = db.transaction(["workspace", "photos"]);
    const [storedManifest, records] = await Promise.all([
      requestResult<Manifest | undefined>(transaction.objectStore("workspace").get("current")),
      requestResult<StoredPhoto[]>(transaction.objectStore("photos").getAll()),
    ]);
    manifest = storedManifest ?? emptyManifest;
    const byId = new Map(records.map((record) => [record.id, record]));
    function photos(ids: string[]) {
      return ids.flatMap((id) => {
        const record = byId.get(id);
        if (!record) return [];
        const { analysisVersion, result, ...photo } = record;
        const restored = { ...photo,
          resample: analysisVersion !== ANALYSIS_VERSION,
          result: analysisVersion === ANALYSIS_VERSION ? result : undefined,
          url: URL.createObjectURL(photo.preview) };
        saved.set(id, restored);
        return [restored];
      });
    }
    const hasStaleReferences = manifest.references.some((id) => {
      const record = byId.get(id);
      return record?.result && record.analysisVersion !== ANALYSIS_VERSION;
    });
    return {
      references: photos(manifest.references),
      candidates: photos(manifest.candidates),
      preferences: manifest.preferences,
      hasStaleReferences,
    };
  }

  async function save(references: Photo[], candidates: Photo[], preferences?: WorkspacePreferences) {
    const next = new Map([...references, ...candidates].map((photo) => [photo.id, photo]));
    const nextManifest: Manifest = {
      revision: manifest.revision + 1,
      references: references.map(({ id }) => id),
      candidates: candidates.map(({ id }) => id),
      preferences,
    };
    const transaction = db.transaction(["workspace", "photos"], "readwrite");
    const done = committed(transaction);
    const workspaceStore = transaction.objectStore("workspace");
    const photoStore = transaction.objectStore("photos");
    const check = workspaceStore.get("current");
    let conflict = false;

    // Issue writes in the request callback so the transaction stays active in Safari.
    check.onsuccess = () => {
      const current = check.result as Manifest | undefined;
      if ((current?.revision ?? 0) !== manifest.revision) {
        conflict = true;
        transaction.abort();
        return;
      }
      for (const id of [...manifest.references, ...manifest.candidates]) {
        if (!next.has(id)) photoStore.delete(id);
      }
      for (const [id, photo] of next) {
        if (saved.get(id) === photo) continue;
        const { file, preview, width, height, pixels, result } = photo;
        const record: StoredPhoto = { id, file, preview, width, height, pixels, result,
          analysisVersion: photo.resample ? PENDING_ANALYSIS_VERSION : ANALYSIS_VERSION };
        photoStore.put(record);
      }
      workspaceStore.put(nextManifest, "current");
    };
    try {
      await done;
    } catch (error) {
      if (conflict) throw new Error("Another tab changed this workspace. Saving is paused here. Reload to restore the latest saved workspace.");
      throw error;
    }
    manifest = nextManifest;
    saved = next;
  }

  return { restore, save, close: () => db.close() };
}
