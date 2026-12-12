import type { DataItem, SimilarityGroup } from '@sorta/core';
import { useEffect, useMemo, useState } from 'react';
import { findGroups, type Progress } from '../lib/similar';

interface State {
  key: string;
  groups: SimilarityGroup[];
  failed: boolean;
}

/** Groups for the files in scope, recomputed only when that set changes. */
export function useSimilarGroups(items: DataItem[], active: boolean) {
  const key = useMemo(() => items.map((i) => `${i.id}:${i.size}:${i.modifiedMs}`).join(), [items]);
  const [state, setState] = useState<State>({ key: '', groups: [], failed: false });
  const [progress, setProgress] = useState<Progress & { key: string }>();
  const stale = active && state.key !== key;

  useEffect(() => {
    if (!stale) return;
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
  };
}
