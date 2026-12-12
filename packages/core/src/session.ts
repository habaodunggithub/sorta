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

/**
 * Drops every decision and undo step that mentions these items, for files that
 * were changed or are gone. Skipped groups stay skipped.
 */
export function forgetItems(state: SessionState, ids: ReadonlySet<string>): SessionState {
  if (ids.size === 0) return state;
  return {
    decisions: Object.fromEntries(Object.entries(state.decisions).filter(([id]) => !ids.has(id))),
    skippedGroupIds: state.skippedGroupIds,
    history: state.history.flatMap((batch) => {
      const changes = batch.changes.filter((change) => !ids.has(change.itemId));
      if (changes.length === batch.changes.length) return [batch];
      return changes.length || batch.skippedGroupId ? [{ ...batch, changes }] : [];
    }),
  };
}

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

export type SortOrder = 'newest' | 'oldest' | 'largest' | 'name';

export interface Scope {
  /** null means every added folder. */
  folderId: string | null;
  kind: KindFilter;
  sort?: SortOrder;
  minBytes?: number;
  modifiedFromMs?: number;
  /** Added folders whose subfolders are switched off. */
  shallowFolderIds?: ReadonlySet<string>;
}

const COMPARE: Record<SortOrder, (a: DataItem, b: DataItem) => number> = {
  newest: (a, b) => b.modifiedMs - a.modifiedMs,
  oldest: (a, b) => a.modifiedMs - b.modifiedMs,
  largest: (a, b) => b.size - a.size,
  name: (a, b) => a.name.localeCompare(b.name),
};

/** A file below a subfolder. Subfolders themselves are direct entries, never nested. */
export const isNested = (item: DataItem): boolean => item.relativePath.includes('/');

export function itemsInScope(items: readonly DataItem[], scope: Scope): DataItem[] {
  const { folderId, kind, minBytes = 0, modifiedFromMs, shallowFolderIds } = scope;
  return items
    .filter(
      (item) =>
        (folderId === null || item.folderId === folderId) &&
        matchesKind(item.kind, kind) &&
        !(shallowFolderIds?.has(item.folderId) && isNested(item)) &&
        item.size >= minBytes &&
        (modifiedFromMs === undefined || item.modifiedMs >= modifiedFromMs),
    )
    .sort(COMPARE[scope.sort ?? 'newest']);
}

const isWithin = (item: DataItem, folder: DataItem): boolean =>
  item.folderId === folder.folderId && item.relativePath.startsWith(`${folder.relativePath}/`);

/** Files that leave together with a folder marked Remove. */
export function coveredIds(
  items: readonly DataItem[],
  decisions: SessionState['decisions'],
): Set<string> {
  const leaving = items.filter((i) => i.kind === 'folder' && decisions[i.id] === 'remove');
  return new Set(
    items.filter((item) => leaving.some((folder) => isWithin(item, folder))).map((item) => item.id),
  );
}

/** True when the user chose to keep something inside this folder. */
export function holdsKeptFile(
  folder: DataItem,
  items: readonly DataItem[],
  decisions: SessionState['decisions'],
): boolean {
  return items.some((item) => decisions[item.id] === 'keep' && isWithin(item, folder));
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
  // A file inside a removed folder is already counted in the folder's size.
  const covered = coveredIds(items, decisions);
  for (const item of items) {
    const decision = decisions[item.id];
    if (!decision) continue;
    stats[decision] += 1;
    if (decision === 'remove' && !covered.has(item.id)) stats.removeBytes += item.size;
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

/**
 * The group to show: the preferred one if it is still open, else the first one, not
 * skipped, that still has at least two undecided members in scope.
 */
export function currentGroup(
  groups: readonly SimilarityGroup[],
  state: SessionState,
  scopedIds: ReadonlySet<string>,
  preferredId?: string,
): GroupView {
  const skipped = new Set(state.skippedGroupIds);
  const open = (index: number): GroupView | undefined => {
    const group = groups[index];
    const memberIds =
      group?.memberIds.filter((id) => scopedIds.has(id) && !state.decisions[id]) ?? [];
    return group && memberIds.length >= 2
      ? { index, total: groups.length, group, memberIds }
      : undefined;
  };
  const preferred = open(groups.findIndex((g) => g.id === preferredId));
  if (preferred) return preferred;
  for (const [index, group] of groups.entries()) {
    const view = !skipped.has(group.id) && open(index);
    if (view) return view;
  }
  return { index: groups.length, total: groups.length, memberIds: [] };
}
