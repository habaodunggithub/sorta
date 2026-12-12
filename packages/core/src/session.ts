import { matchesKind } from './kinds';
import type { DataItem, Decision, KindFilter, SimilarityGroup } from './types';

export interface Change {
  itemId: string;
  previous: Decision | null;
  next: Decision | null;
}

/** One user action. Undo reverts a whole batch at once. */
export interface Batch {
  changes: Change[];
  skippedGroupId?: string;
}

export interface SessionState {
  decisions: Record<string, Decision>;
  skippedGroupIds: string[];
  history: Batch[];
}

export const emptySession = (): SessionState => ({
  decisions: {},
  skippedGroupIds: [],
  history: [],
});

export function createBatch(
  state: SessionState,
  updates: ReadonlyArray<readonly [itemId: string, next: Decision | null]>,
): Batch {
  return {
    changes: updates.map(([itemId, next]) => ({
      itemId,
      previous: state.decisions[itemId] ?? null,
      next,
    })),
  };
}

function withDecisions(
  decisions: Record<string, Decision>,
  entries: ReadonlyArray<readonly [string, Decision | null]>,
): Record<string, Decision> {
  const result = { ...decisions };
  for (const [itemId, decision] of entries) {
    if (decision) result[itemId] = decision;
    else delete result[itemId];
  }
  return result;
}

export function applyBatch(state: SessionState, batch: Batch): SessionState {
  return {
    decisions: withDecisions(
      state.decisions,
      batch.changes.map((c) => [c.itemId, c.next] as const),
    ),
    skippedGroupIds: batch.skippedGroupId
      ? [...state.skippedGroupIds, batch.skippedGroupId]
      : state.skippedGroupIds,
    history: [...state.history, batch],
  };
}

export function undo(state: SessionState): SessionState {
  const batch = state.history.at(-1);
  if (!batch) return state;
  return {
    decisions: withDecisions(
      state.decisions,
      batch.changes.map((c) => [c.itemId, c.previous] as const),
    ),
    skippedGroupIds: state.skippedGroupIds.filter((id) => id !== batch.skippedGroupId),
    history: state.history.slice(0, -1),
  };
}

export interface Scope {
  /** null means every added folder. */
  folderId: string | null;
  kind: KindFilter;
}

export function itemsInScope(items: readonly DataItem[], scope: Scope): DataItem[] {
  return items.filter(
    (item) =>
      (scope.folderId === null || item.folderId === scope.folderId) &&
      matchesKind(item.kind, scope.kind),
  );
}

export function nextUndecided(
  items: readonly DataItem[],
  decisions: SessionState['decisions'],
): DataItem | undefined {
  return items.find((item) => !decisions[item.id]);
}

export interface SessionStats {
  keep: number;
  remove: number;
  skip: number;
  removeBytes: number;
}

export function sessionStats(
  items: readonly DataItem[],
  decisions: SessionState['decisions'],
): SessionStats {
  const stats: SessionStats = { keep: 0, remove: 0, skip: 0, removeBytes: 0 };
  for (const item of items) {
    const decision = decisions[item.id];
    if (!decision) continue;
    stats[decision] += 1;
    if (decision === 'remove') stats.removeBytes += item.size;
  }
  return stats;
}

export interface GroupView {
  /** Position of the current group; equals `total` when none is left. */
  index: number;
  total: number;
  group?: SimilarityGroup;
  memberIds: string[];
}

/** First group, not skipped, that still has at least two undecided members in scope. */
export function currentGroup(
  groups: readonly SimilarityGroup[],
  state: SessionState,
  scopedIds: ReadonlySet<string>,
): GroupView {
  const skipped = new Set(state.skippedGroupIds);
  for (const [index, group] of groups.entries()) {
    if (skipped.has(group.id)) continue;
    const memberIds = group.memberIds.filter((id) => scopedIds.has(id) && !state.decisions[id]);
    if (memberIds.length >= 2) return { index, total: groups.length, group, memberIds };
  }
  return { index: groups.length, total: groups.length, memberIds: [] };
}
