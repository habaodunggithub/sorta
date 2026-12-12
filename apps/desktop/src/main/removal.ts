import { checkIdentity } from '@sorta/core';
import type { ItemRecord, Store } from './db';
import { identityOf, isContained, statIfPresent } from './fs';

export type Trash = (path: string) => Promise<void>;

export interface RemovalCounts {
  trashed: number;
  failed: number;
  changed: number;
}

type Outcome = keyof RemovalCounts;

async function removeOne(store: Store, item: ItemRecord, trash: Trash): Promise<Outcome> {
  const folder = store.folders().find((f) => f.id === item.folderId);
  if (!folder || !(await isContained(folder.path, item.path))) return 'failed';

  // Checked last, right before the move, to keep the race window small.
  const stats = await statIfPresent(item.path);
  if (stats && !stats.isFile()) return 'failed';
  const current = stats && identityOf(stats);
  const check = checkIdentity(item, current);
  if (check === 'missing') {
    store.deleteItem(item.id);
    return 'changed';
  }
  if (check === 'stale') {
    // The user reviewed different content: ask again.
    store.discardDecision(item.id);
    store.updateIdentity(item.id, current!);
    return 'changed';
  }

  const operation = store.beginOperation(item.id, item.path);
  try {
    await trash(item.path);
  } catch (error) {
    store.finishOperation(operation, 'failed', String(error));
    return 'failed';
  }
  if (await statIfPresent(item.path)) {
    store.finishOperation(operation, 'failed', 'File is still present');
    return 'failed';
  }
  store.finishOperation(operation, 'applied');
  store.deleteItem(item.id);
  return 'trashed';
}

/** Moves reviewed files to the Trash. Only files currently marked Remove are touched. */
export async function removeToTrash(
  store: Store,
  itemIds: readonly string[],
  trash: Trash,
): Promise<RemovalCounts> {
  const counts: RemovalCounts = { trashed: 0, failed: 0, changed: 0 };
  const { decisions } = store.session();
  for (const id of new Set(itemIds)) {
    const item = store.item(id);
    if (!item || decisions[id] !== 'remove') continue;
    try {
      counts[await removeOne(store, item, trash)] += 1;
    } catch {
      counts.failed += 1;
    }
  }
  // What was executed cannot be undone from here, so the undo log ends at this point.
  if (counts.trashed > 0) store.clearHistory();
  return counts;
}

/** Settles operations cut short by a crash. Never retries them. */
export async function reconcileOperations(store: Store): Promise<void> {
  for (const operation of store.unfinishedOperations()) {
    if (await statIfPresent(operation.path)) {
      store.finishOperation(operation.id, 'failed', 'Interrupted before the file moved');
    } else {
      store.finishOperation(operation.id, 'unknown', 'Interrupted; the file is no longer there');
      store.deleteItem(operation.itemId);
    }
  }
}
