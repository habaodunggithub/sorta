import { open } from 'node:fs/promises';
import { basename } from 'node:path';
import { extensionOf, isRunnableName } from '@sorta/core';
import type { ItemRecord, Store } from './db';
import { isContained, statIfPresent } from './fs';

/** The item, if it still exists inside its folder. */
export async function locateItem(store: Store, id: string): Promise<ItemRecord | null> {
  const item = store.item(id);
  const folder = item && store.folders().find((f) => f.id === item.folderId);
  if (!item || !folder || !(await isContained(folder.path, item.path))) return null;
  return (await statIfPresent(item.path)) ? item : null;
}

/** Types Windows runs, installs or registers when opened, beyond the common list. */
const WINDOWS_RUNNABLE = new Set(
  (
    'application appinstaller appref-ms appx appxbundle chm cpl diagcab gadget hta inf js jse ' +
    'msc msix msixbundle msp mst msu pif pl ps1xml psc1 psd1 psm1 py pyw pyz rb reg scf ' +
    'settingcontent-ms url vb vbe website ws wsc wsf wsh'
  ).split(' '),
);

/** True for programs and scripts, which Sorta must never start. */
export async function isRunnable(path: string, platform = process.platform): Promise<boolean> {
  // Windows reads "setup.exe." and "setup.exe " as "setup.exe".
  const name = platform === 'win32' ? basename(path).replace(/[. ]+$/, '') : basename(path);
  if (isRunnableName(name)) return true;
  if (platform === 'win32' && WINDOWS_RUNNABLE.has(extensionOf(name))) return true;
  const file = await open(path, 'r');
  try {
    const { buffer } = await file.read(Buffer.alloc(4), 0, 4, 0);
    return buffer.toString('latin1') === '\x7fELF' || buffer.toString('latin1', 0, 2) === '#!';
  } finally {
    await file.close();
  }
}
