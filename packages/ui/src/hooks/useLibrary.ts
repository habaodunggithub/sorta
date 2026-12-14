import {
  applyBatch,
  createBatch,
  emptySession,
  undo as undoSession,
  type Batch,
  type Decision,
  type SessionState,
} from '@sorta/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AddFolderResult, RemovalResult, ScanProgress, Snapshot } from '../api';

const EMPTY: Snapshot = { folders: [], items: [], session: emptySession() };
const TOAST_MS = 1800;

export type Updates = ReadonlyArray<readonly [string, Decision | null]>;

/** Mirrors the library owned by the main process, applying the same reducer. */
export function useLibrary() {
  const [snapshot, setSnapshot] = useState(EMPTY);
  const [scanning, setScanning] = useState(true);
  const [scan, setScan] = useState<ScanProgress>({ found: 0, total: 0 });
  const [message, setMessage] = useState('');
  // Read by handlers so that fast key presses never act on a stale session.
  const session = useRef<SessionState>(EMPTY.session);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // A new scan supersedes a running one; the screen stays until the last one ends.
  const running = useRef(0);

  const notify = useCallback((text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(''), TOAST_MS);
  }, []);

  const adopt = useCallback((next: Snapshot) => {
    session.current = next.session;
    setSnapshot(next);
  }, []);

  const finished = useCallback(() => {
    running.current -= 1;
    if (running.current === 0) setScanning(false);
  }, []);

  // Starts in the scanning state; only promise callbacks update it.
  const reload = useCallback(
    (folderId?: string) => {
      running.current += 1;
      return window.sorta
        .load(folderId)
        .then(adopt, () => notify('Could not read your folders'))
        .finally(finished);
    },
    [adopt, notify, finished],
  );

  useEffect(() => {
    const stop = window.sorta.onScanProgress(setScan);
    void reload();
    return stop;
  }, [reload]);

  const rescan = useCallback(
    (folderId?: string) => {
      setScan({ found: 0, total: 0 });
      setScanning(true);
      return reload(folderId);
    },
    [reload],
  );

  const setSession = useCallback((next: SessionState) => {
    session.current = next;
    setSnapshot((current) => ({ ...current, session: next }));
  }, []);

  const persist = useCallback(
    (write: Promise<void>) => {
      write.catch(() => {
        notify('Could not save that decision');
        void reload();
      });
    },
    [notify, reload],
  );

  const commit = useCallback(
    (batch: Batch) => {
      setSession(applyBatch(session.current, batch));
      persist(window.sorta.commit(batch));
    },
    [persist, setSession],
  );

  const decide = useCallback(
    (updates: Updates) => commit(createBatch(session.current, updates)),
    [commit],
  );

  const skipGroup = useCallback(
    (skippedGroupId: string) => commit({ changes: [], skippedGroupId }),
    [commit],
  );

  /** Swipe shows what is in the folder in its place. Undo packs it again. */
  const unpack = useCallback(
    (folderId: string) => commit({ changes: [], unpackedId: folderId }),
    [commit],
  );

  const undo = useCallback(() => {
    if (session.current.history.length === 0) return;
    setSession(undoSession(session.current));
    persist(window.sorta.undo());
    notify('Last decision undone');
  }, [notify, persist, setSession]);

  const addFolder = useCallback(
    async (request: () => Promise<AddFolderResult>) => {
      setScan({ found: 0, total: 0 });
      setScanning(true);
      running.current += 1;
      try {
        const result = await request();
        if (result.status === 'added') adopt(result.snapshot);
        if (result.status === 'rejected') notify(result.reason);
        return result.status === 'added' ? result.folderId : null;
      } catch {
        notify('Could not add that folder');
        return null;
      } finally {
        finished();
      }
    },
    [adopt, notify, finished],
  );

  const removeFolder = useCallback(
    async (id: string) => adopt(await window.sorta.removeFolder(id)),
    [adopt],
  );

  const setSubfolders = useCallback((id: string, on: boolean) => {
    setSnapshot((current) => ({
      ...current,
      folders: current.folders.map((f) => (f.id === id ? { ...f, subfolders: on } : f)),
    }));
    void window.sorta.setSubfolders(id, on);
  }, []);

  /** Shows a folder's cloud-only files, which needs a new scan, or leaves them out. */
  const setCloudFiles = useCallback(
    async (id: string, download: boolean) => {
      if (!window.sorta.setCloudFiles) return;
      if (download) {
        setScan({ found: 0, total: 0 });
        setScanning(true);
      }
      running.current += 1;
      try {
        adopt(await window.sorta.setCloudFiles(id, download));
      } catch {
        notify('Could not save that choice');
      } finally {
        finished();
      }
    },
    [adopt, notify, finished],
  );

  const resetSession = useCallback(async () => {
    adopt(await window.sorta.resetSession());
    notify('Session reset');
  }, [adopt, notify]);

  const confirmRemoval = useCallback(
    async (ids: string[]): Promise<RemovalResult[] | null> => {
      try {
        const report = await window.sorta.confirmRemoval(ids);
        adopt(report.snapshot);
        return report.results;
      } catch {
        notify('Could not move files to Trash');
        await reload();
        return null;
      }
    },
    [adopt, notify, reload],
  );

  return {
    ...snapshot,
    scanning,
    scan,
    message,
    notify,
    decide,
    skipGroup,
    unpack,
    undo,
    addFolder,
    removeFolder,
    setSubfolders,
    setCloudFiles,
    rescan,
    resetSession,
    confirmRemoval,
  };
}
