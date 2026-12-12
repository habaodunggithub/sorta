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
import type { AddFolderResult, Snapshot } from '../../../shared/api';

const EMPTY: Snapshot = { folders: [], items: [], session: emptySession() };
const TOAST_MS = 1800;

export type Updates = ReadonlyArray<readonly [string, Decision | null]>;

/** Mirrors the library owned by the main process, applying the same reducer. */
export function useLibrary() {
  const [snapshot, setSnapshot] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [scanned, setScanned] = useState(0);
  const [message, setMessage] = useState('');
  // Read by handlers so that fast key presses never act on a stale session.
  const session = useRef<SessionState>(EMPTY.session);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const notify = useCallback((text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(''), TOAST_MS);
  }, []);

  const adopt = useCallback((next: Snapshot) => {
    session.current = next.session;
    setSnapshot(next);
  }, []);

  // Starts in the loading state; only promise callbacks update it.
  const reload = useCallback(
    () =>
      window.sorta
        .load()
        .then(adopt, () => notify('Could not read your folders'))
        .finally(() => setLoading(false)),
    [adopt, notify],
  );

  useEffect(() => {
    const stop = window.sorta.onScanProgress(setScanned);
    void reload();
    return stop;
  }, [reload]);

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

  const undo = useCallback(() => {
    if (session.current.history.length === 0) return;
    setSession(undoSession(session.current));
    persist(window.sorta.undo());
    notify('Last decision undone');
  }, [notify, persist, setSession]);

  const addFolder = useCallback(
    async (request: () => Promise<AddFolderResult>) => {
      setLoading(true);
      setScanned(0);
      try {
        const result = await request();
        if (result.status === 'added') adopt(result.snapshot);
        if (result.status === 'rejected') notify(result.reason);
        return result.status === 'added' ? result.folderId : null;
      } catch {
        notify('Could not add that folder');
        return null;
      } finally {
        setLoading(false);
      }
    },
    [adopt, notify],
  );

  const reset = useCallback(async () => {
    adopt(await window.sorta.reset());
    notify('Session reset');
  }, [adopt, notify]);

  const confirmRemoval = useCallback(
    async (ids: string[]) => {
      try {
        const report = await window.sorta.confirmRemoval(ids);
        adopt(report.snapshot);
        const parts = [`${report.trashed} moved to Trash`];
        if (report.failed) parts.push(`${report.failed} failed`);
        if (report.changed) parts.push(`${report.changed} changed, review again`);
        notify(parts.join(' · '));
        return report.trashed;
      } catch {
        notify('Could not move files to Trash');
        await reload();
        return 0;
      }
    },
    [adopt, notify, reload],
  );

  return {
    ...snapshot,
    loading,
    scanned,
    message,
    notify,
    decide,
    skipGroup,
    undo,
    addFolder,
    reset,
    confirmRemoval,
  };
}

export type LibraryState = ReturnType<typeof useLibrary>;
