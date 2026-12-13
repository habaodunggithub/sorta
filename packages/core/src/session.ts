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
  /** A folder item that Swipe now shows as its contents. */
  unpackedId?: string;
}

export interface SessionState {
  decisions: Record<string, Decision>;
  skippedGroupIds: string[];
  /** Folder items unpacked in Swipe. */
  unpackedIds: string[];
  history: Batch[];
}

export const emptySession = (): SessionState => ({
  decisions: {},
  skippedGroupIds: [],
  unpackedIds: [],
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
    unpackedIds: state.unpackedIds,
    history: state.history.flatMap((batch) => {
      const changes = batch.changes.filter((change) => !ids.has(change.itemId));
      if (changes.length === batch.changes.length) return [batch];
      return changes.length || batch.skippedGroupId || batch.unpackedId
        ? [{ ...batch, changes }]
        : [];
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
    unpackedIds: batch.unpackedId ? [...state.unpackedIds, batch.unpackedId] : state.unpackedIds,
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
    unpackedIds: state.unpackedIds.filter((id) => id !== batch.unpackedId),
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

/** Anything below a subfolder, including the folders further down. */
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

const folderKey = (folderId: string, relativePath: string) => `${folderId}\0${relativePath}`;

/** Paths of the directories above an item, nearest first. */
function parentsOf(item: DataItem): string[] {
  const parts = item.relativePath.split('/');
  return parts.slice(1).map((_, index) => parts.slice(0, parts.length - 1 - index).join('/'));
}

/**
 * Swipe's queue, one level at a time: what lies in a folder that is an item of
 * its own waits behind that folder until it is unpacked, and then takes its
 * place, in the given order. Files in a directory that is not an item (it holds
 * something hidden, say) are not held back.
 *
 * `items` are in scope and sorted; `all` says which directories are items.
 */
export function unpackedQueue(
  items: readonly DataItem[],
  all: readonly DataItem[],
  unpackedIds: ReadonlySet<string>,
): DataItem[] {
  const folders = new Map(
    all.filter((i) => i.kind === 'folder').map((i) => [folderKey(i.folderId, i.relativePath), i]),
  );
  const present = new Set(items.map((i) => i.id));
  const children = new Map<string | null, DataItem[]>();
  for (const item of items) {
    const above = parentsOf(item)
      .map((path) => folders.get(folderKey(item.folderId, path)))
      .filter((folder): folder is DataItem => !!folder);
    // Hidden while any folder above it is still packed.
    if (above.some((folder) => !unpackedIds.has(folder.id))) continue;
    // Under the nearest folder that holds a place in the queue; filters may leave one out.
    const parent = above.find((folder) => present.has(folder.id))?.id ?? null;
    const siblings = children.get(parent) ?? [];
    siblings.push(item);
    children.set(parent, siblings);
  }
  const queue: DataItem[] = [];
  const add = (parent: string | null) => {
    for (const item of children.get(parent) ?? []) {
      if (item.kind === 'folder' && unpackedIds.has(item.id)) add(item.id);
      else queue.push(item);
    }
  };
  add(null);
  return queue;
}

/** What is directly inside a folder item, folders first, then by name. */
export function folderContents(folder: DataItem, all: readonly DataItem[]): DataItem[] {
  const prefix = `${folder.relativePath}/`;
  return all
    .filter(
      (item) =>
        item.folderId === folder.folderId &&
        item.relativePath.startsWith(prefix) &&
        !item.relativePath.slice(prefix.length).includes('/'),
    )
    .sort(
      (a, b) =>
        Number(b.kind === 'folder') - Number(a.kind === 'folder') ||
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
}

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
