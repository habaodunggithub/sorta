import type { RemovalResult } from '@sorta/ui/api';
import type { Device, TrashStatus } from './device';
import type { ItemRecord, Store } from './store';

type Outcome = Pick<RemovalResult, 'status' | 'message'>;

const OUTCOMES: Record<TrashStatus, Outcome> = {
  trashed: { status: 'success', message: 'Moved to Trash' },
  changed: { status: 'changed', message: 'Changed since you reviewed it. Review it again.' },
  missing: { status: 'changed', message: 'No longer there. Nothing was done.' },
  outside: { status: 'failed', message: 'No longer inside the folder you added. Not moved.' },
  unsupported: {
    status: 'failed',
    message: 'The system Trash is not available for this file. Not deleted.',
  },
  access: {
    status: 'failed',
    message: 'Android only moves this file when Sorta may access all files. Not moved.',
  },
  declined: { status: 'failed', message: 'You cancelled the request. Not moved.' },
  failed: { status: 'failed', message: 'Still in place after the move. Not deleted.' },
};

/** Moves reviewed files to the Trash. Only files currently marked Remove are touched. */
export async function removeToTrash(
  store: Store,
  device: Device,
  itemIds: readonly string[],
): Promise<RemovalResult[]> {
  const { decisions } = store.session();
  const folders = new Map(store.sources().map((source) => [source.id, source.path]));
  const items = [...new Set(itemIds)]
    .map((id) => store.item(id))
    .filter((item): item is ItemRecord => !!item && decisions[item.id] === 'remove');
  if (items.length === 0) return [];

  // If anything goes wrong from here, the journal keeps these items until a scan
  // shows what is still there. Nothing is retried by itself.
  await store.beginOperations(items.map((item) => item.id));
  const answers = await device.trash(
    items.map((item) => ({
      id: item.id,
      folder: folders.get(item.sourceId)!,
      expected: { size: item.size, mtimeNs: item.mtimeNs, ino: item.ino, dev: item.dev },
    })),
  );

  const byId = new Map(answers.map((answer) => [answer.id, answer]));
  const results: RemovalResult[] = [];
  const gone: string[] = [];
  let moved = false;
  for (const item of items) {
    const answer = byId.get(item.id);
    const status = answer?.status ?? 'failed';
    results.push({ itemId: item.id, name: item.name, ...OUTCOMES[status] });
    if (status === 'trashed') {
      gone.push(item.id);
      moved = true;
    } else if (status === 'missing') {
      gone.push(item.id);
    } else if (status === 'changed') {
      // The user reviewed different content: ask again.
      await store.discardDecision(item.id);
      if (answer?.identity) await store.updateIdentity(item.id, answer.identity);
    }
  }
  await store.deleteItems(gone);
  // What was executed cannot be undone from here, so the undo log ends at this point.
  if (moved) await store.clearHistory();
  await store.finishOperations(items.map((item) => item.id));
  return results;
}
