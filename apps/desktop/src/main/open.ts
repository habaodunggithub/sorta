import { open } from 'node:fs/promises';
import { extensionOf } from '@sorta/core';
import type { ItemRecord, Store } from './db';
import { isContained, statIfPresent } from './fs';

/** Types a desktop may run instead of showing. */
const RUNNABLE = new Set(
  'appimage bat bin cmd com deb desktop exe flatpakref jar lnk msi ps1 rpm run scr sh vbs'.split(
    ' ',
  ),
);

/** The item, if it still exists inside its folder. */
export async function locateItem(store: Store, id: string): Promise<ItemRecord | null> {
  const item = store.item(id);
  const folder = item && store.folders().find((f) => f.id === item.folderId);
  if (!item || !folder || !(await isContained(folder.path, item.path))) return null;
  return (await statIfPresent(item.path)) ? item : null;
}

/** True for programs and scripts, which Sorta must never start. */
export async function isRunnable(path: string): Promise<boolean> {
  if (RUNNABLE.has(extensionOf(path))) return true;
  const file = await open(path, 'r');
  try {
    const { buffer } = await file.read(Buffer.alloc(4), 0, 4, 0);
    return buffer.toString('latin1') === '\x7fELF' || buffer.toString('latin1', 0, 2) === '#!';
  } finally {
    await file.close();
  }
}
