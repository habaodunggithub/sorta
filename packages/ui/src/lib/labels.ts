import type { DataItem, KindFilter } from '@sorta/core';
import type { IconName } from '../design/icons';

export const KIND_ICONS: Record<KindFilter, IconName> = {
  'All files': 'layers',
  Images: 'photo',
  Videos: 'video',
  PDF: 'file',
  Documents: 'file',
  Text: 'file',
  Audio: 'audio',
  Folders: 'folder',
  Archives: 'archive',
  Other: 'file',
};

export const typeLabel = (item: DataItem): string =>
  item.kind === 'folder' ? 'FOLDER' : item.ext.toUpperCase() || 'FILE';

/** Folders and ZIP archives are looked into instead of previewed. */
export const isContainer = (item: DataItem): boolean =>
  item.kind === 'folder' || item.ext === 'zip';

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** What a phone's own system calls things, and what it does with removed files. */
export function phoneWords(device: { system?: 'android' | 'ios' } | undefined) {
  const ios = device?.system === 'ios';
  return {
    library: ios ? 'All photos & videos' : 'All photos, videos & audio',
    noAlbums: ios ? 'No albums yet.' : 'No folders with photos, videos or audio yet.',
    folderTrash: ios
      ? 'A folder cannot be moved to Trash on an iPhone. Unpack it instead.'
      : 'Android cannot move a folder to Trash. Unpack it instead.',
    trashNote: ios
      ? ' iOS keeps them in Recently Deleted for 30 days.'
      : ' Android empties them from the Trash after 30 days.',
  };
}
