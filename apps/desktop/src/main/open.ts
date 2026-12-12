import { open } from 'node:fs/promises';
import { basename } from 'node:path';
import { isRunnableName } from '@sorta/core';
import type { ItemRecord, Store } from './db';
import { isContained, statIfPresent } from './fs';

/** The item, if it still exists inside its folder. */
export async function locateItem(store: Store, id: string): Promise<ItemRecord | null> {
  const item = store.item(id);
  const folder = item && store.folders().find((f) => f.id === item.folderId);
  if (!item || !folder || !(await isContained(folder.path, item.path))) return null;
  return (await statIfPresent(item.path)) ? item : null;
}

/** True for programs and scripts, which Sorta must never start. */
export async function isRunnable(path: string): Promise<boolean> {
  if (isRunnableName(basename(path))) return true;
  const file = await open(path, 'r');
  try {
    const { buffer } = await file.read(Buffer.alloc(4), 0, 4, 0);
    return buffer.toString('latin1') === '\x7fELF' || buffer.toString('latin1', 0, 2) === '#!';
  } finally {
    await file.close();
  }
}
