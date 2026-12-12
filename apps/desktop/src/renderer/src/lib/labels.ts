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
