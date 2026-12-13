import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { dirname, sep } from 'node:path';
import { checkIdentity } from '@sorta/core';
import type { Blocker, RemovalResult } from '@sorta/ui/api';
import type { ItemRecord, Store } from './db';
import { identityOf, isContained, statIfPresent } from './fs';
import { plainTrash, type TrashBatch, type TrashRules } from './trash';
import { inspectTree } from './walk';

export type Trash = (path: string) => Promise<void>;

type Outcome = Pick<RemovalResult, 'status' | 'message'>;

const failed = (message: string): Outcome => ({ status: 'failed', message });
const changed = (message: string): Outcome => ({ status: 'changed', message });

const isWithin = (path: string, directory: string) => path.startsWith(directory + sep);

/** Folders first, outer before inner: what is inside them leaves with them. */
const foldersFirst = (items: ItemRecord[]) =>
  items.sort(
    (a, b) =>
      Number(a.tree === null) - Number(b.tree === null) ||
      (a.tree === null ? 0 : a.path.length - b.path.length),
  );

const found = (store: Store, ids: readonly string[]): ItemRecord[] =>
  [...new Set(ids)].map((id) => store.item(id)).filter((item): item is ItemRecord => !!item);

/** Why this item may not be moved, or null. Nothing is modified. */
async function obstacle(store: Store, item: ItemRecord, bin: TrashBatch): Promise<string | null> {
  const folder = store.folders().find((f) => f.id === item.folderId);
  if (!folder || !(await isContained(folder.path, item.path))) {
    return 'No longer inside the folder you added. Not moved.';
  }
  if (item.partial) return 'Holds hidden files, links or unreadable parts. Not moved.';
  if (item.tree !== null) {
    const { decisions } = store.session();
    const kept = store
      .items(item.folderId)
      .some((other) => decisions[other.id] === 'keep' && isWithin(other.path, item.path));
    if (kept) return 'Contains files you chose to keep. Not moved.';
  }
  try {
    await access(dirname(item.path), constants.W_OK);
  } catch {
    return 'Read-only location or no permission. Not moved.';
  }
  return bin.refusal(item);
}

/** Items the confirmation dialog should warn about. */
export async function preflight(
  store: Store,
  itemIds: readonly string[],
  rules: TrashRules = plainTrash,
): Promise<Blocker[]> {
  const bin = rules();
  const blockers: Blocker[] = [];
  // In the order they would be moved, which decides what still fits.
  for (const item of foldersFirst(found(store, itemIds))) {
    const reason = await obstacle(store, item, bin).catch(() => 'This item cannot be checked.');
    if (reason) blockers.push({ itemId: item.id, reason });
  }
  return blockers;
}

/** The item as it is on disk now, or what to report if it is not what was reviewed. */
async function verify(store: Store, item: ItemRecord): Promise<Outcome | null> {
  const stats = await statIfPresent(item.path);
  if (!stats) {
    store.deleteItem(item.id);
    return changed('No longer there. Nothing was done.');
  }
  const again = 'Changed since you reviewed it. Review it again.';
  if (item.tree === null) {
    if (!stats.isFile()) return failed('Not a regular file. Not moved.');
    const current = identityOf(stats);
    if (checkIdentity(item, current) === 'ok') return null;
    // The user reviewed different content: ask again.
    store.discardDecision(item.id);
    store.updateIdentity(item.id, current);
    return changed(again);
  }
  if (!stats.isDirectory()) return failed('Not a folder any more. Not moved.');
  const now = await inspectTree(item.path);
  if (now && now.tree === item.tree && now.identity.ino === item.ino) return null;
  store.discardDecision(item.id);
  if (now) store.updateIdentity(item.id, now.identity, now.tree);
  return changed(again);
}

async function removeOne(
  store: Store,
  item: ItemRecord,
  trash: Trash,
  bin: TrashBatch,
): Promise<Outcome> {
  const reason = await obstacle(store, item, bin);
  if (reason) return failed(reason);
  // Checked last, right before the move, to keep the race window small.
  const difference = await verify(store, item);
  if (difference) return difference;

  const operation = store.beginOperation(item.id, item.path);
  try {
    await trash(item.path);
  } catch (error) {
    store.finishOperation(operation, 'failed', String(error));
    return failed(bin.unavailable);
  }
  if (await statIfPresent(item.path)) {
    store.finishOperation(operation, 'failed', 'File is still present');
    return failed('Still in place after the move. Not deleted.');
  }
  if (!(await bin.arrived(item.path).catch(() => false))) {
    store.finishOperation(operation, 'unknown', 'Not found in the Trash');
    return failed('It left the folder but was not found in the Trash. Check the Trash.');
  }
  store.finishOperation(operation, 'applied');
  return { status: 'success', message: 'Moved to Trash' };
}

/** Moves reviewed items to the Trash. Only items currently marked Remove are touched. */
export async function removeToTrash(
  store: Store,
  itemIds: readonly string[],
  trash: Trash,
  onProgress: (done: number, total: number) => void = () => {},
  rules: TrashRules = plainTrash,
): Promise<RemovalResult[]> {
  const { decisions } = store.session();
  const items = foldersFirst(
    found(store, itemIds).filter((item) => decisions[item.id] === 'remove'),
  );
  const bin = rules();

  const results: RemovalResult[] = [];
  const movedFolders: string[] = [];
  const moved: ItemRecord[] = [];
  for (const [done, item] of items.entries()) {
    onProgress(done, items.length);
    let outcome: Outcome;
    if (movedFolders.some((folder) => isWithin(item.path, folder))) {
      outcome = { status: 'success', message: 'Moved to Trash with its folder' };
    } else {
      outcome = await removeOne(store, item, trash, bin).catch(() =>
        failed('Could not be checked. Not moved.'),
      );
    }
    results.push({ itemId: item.id, name: item.name, ...outcome });
    if (outcome.status !== 'success') continue;
    moved.push(item);
    if (item.tree !== null) movedFolders.push(item.path);
  }

  // Forget what left, including files that went along inside a folder.
  for (const item of moved) {
    if (item.tree !== null) {
      for (const other of store.items(item.folderId)) {
        if (isWithin(other.path, item.path)) store.deleteItem(other.id);
      }
    }
    store.deleteItem(item.id);
  }
  // What was executed cannot be undone from here, so the undo log ends at this point.
  if (moved.length > 0) store.clearHistory();
  onProgress(items.length, items.length);
  return results;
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
