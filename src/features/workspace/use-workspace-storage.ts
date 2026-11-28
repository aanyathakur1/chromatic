import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { openWorkspaceStorage, type WorkspacePreferences } from "@/browser/workspace-storage";
import type { Photo } from "./use-collection";

type Storage = Awaited<ReturnType<typeof openWorkspaceStorage>>;
type Restored = Awaited<ReturnType<Storage["restore"]>>;
type Snapshot = Parameters<Storage["save"]>;

function storageMessage(error: unknown) {
  if (error instanceof DOMException && error.name === "QuotaExceededError") {
    return "Local storage is full. Recent changes are still open here. Remove photographs or free device storage to retry.";
  }
  if (error instanceof Error && error.message.startsWith("Another tab")) return error.message;
  return "Local workspace storage is unavailable. Changes may be lost when you close or reload this page.";
}

export function useWorkspaceStorage(
  references: Photo[], candidates: Photo[], preferences: WorkspacePreferences | undefined,
  restoreWorkspace: (restored: Restored) => void,
) {
  const storage = useRef<Storage | null>(null);
  const readyToSave = useRef(false);
  const saving = useRef(false);
  const queued = useRef<Snapshot | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("Restoring local workspace…");

  useEffect(() => {
    let disposed = false;
    let connection: Storage | undefined;
    async function restore() {
      try {
        connection = await openWorkspaceStorage();
        if (disposed) {
          connection.close();
          return;
        }
        const snapshot = await connection.restore();
        if (disposed) {
          for (const photo of [...snapshot.references, ...snapshot.candidates]) URL.revokeObjectURL(photo.url);
          return;
        }
        storage.current = connection;
        restoreWorkspace(snapshot);
        setStatus("");
      } catch (error) {
        connection?.close();
        if (!disposed) setStatus(storageMessage(error));
      } finally {
        if (!disposed) setReady(true);
      }
    }
    void restore();
    return () => {
      disposed = true;
      connection?.close();
      storage.current = null;
      readyToSave.current = false;
      queued.current = null;
    };
  }, [restoreWorkspace]);

  // Enqueue at the same commit that displays a change so a reload can't
  // outrun a deferred effect after the change is already visible.
  useLayoutEffect(() => {
    const connection = storage.current;
    if (!ready || !connection) return;
    if (!readyToSave.current) {
      readyToSave.current = true;
      return;
    }
    queued.current = [references, candidates, preferences];
    if (saving.current) return;

    async function flush(target: Storage) {
      saving.current = true;
      setStatus("Saving workspace on this device…");
      try {
        while (queued.current && storage.current === target) {
          const snapshot = queued.current;
          queued.current = null;
          try {
            await target.save(...snapshot);
            if (storage.current === target && !queued.current) setStatus("");
          } catch (error) {
            if (storage.current === target) setStatus(storageMessage(error));
          }
        }
      } finally {
        saving.current = false;
      }
    }
    void flush(connection);
  }, [ready, references, candidates, preferences]);

  return { ready, status };
}
