import type { DataItem, SimilarityGroup } from '@sorta/core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { findGroups, type Progress } from '../lib/similar';

interface State {
  key: string;
  groups: SimilarityGroup[];
  failed: boolean;
}

/** Groups for the files in scope, recomputed only when that set changes. */
export function useSimilarGroups(items: DataItem[], active: boolean) {
  const [run, setRun] = useState(0);
  const key = useMemo(
    () =>
      `${run}:${items
        .map((i) => `${i.id}:${i.size}:${i.modifiedMs}`)
        .sort()
        .join()}`,
    [items, run],
  );
  const [state, setState] = useState<State>({ key: '', groups: [], failed: false });
  const [progress, setProgress] = useState<Progress & { key: string }>();
  const stale = active && state.key !== key;

  useEffect(() => {
    if (!stale) return;
    // Leaving Similar mode aborts the comparison; fingerprints made so far are kept.
    const abort = new AbortController();
    findGroups(items, abort.signal, (value) => setProgress({ ...value, key })).then(
      (groups) => !abort.signal.aborted && setState({ key, groups, failed: false }),
      () => !abort.signal.aborted && setState({ key, groups: [], failed: true }),
    );
    return () => abort.abort();
    // `key` stands for `items`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, stale]);

  return {
    groups: state.groups,
    failed: state.failed,
    computing: stale,
    progress: progress?.key === key ? progress : undefined,
    compareAgain: useCallback(() => setRun((value) => value + 1), []),
  };
}
