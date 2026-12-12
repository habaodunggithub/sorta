import type { Batch, DataItem, ImageFingerprint, SessionState } from '@sorta/core';

export interface Folder {
  id: string;
  name: string;
  path: string;
  /** False when the folder cannot be read, e.g. an unplugged drive. */
  available: boolean;
}

export interface Snapshot {
  folders: Folder[];
  items: DataItem[];
  session: SessionState;
}

export type AddFolderResult =
  | { status: 'added'; folderId: string; snapshot: Snapshot }
  | { status: 'rejected'; reason: string }
  | { status: 'cancelled' };

export interface RemovalReport {
  trashed: number;
  failed: number;
  /** Changed or disappeared since review; not touched. */
  changed: number;
  snapshot: Snapshot;
}

export interface SortaApi {
  /** Rescans every added folder. */
  load(): Promise<Snapshot>;
  addFolder(): Promise<AddFolderResult>;
  addDroppedFolder(file: File): Promise<AddFolderResult>;
  commit(batch: Batch): Promise<void>;
  undo(): Promise<void>;
  /** Forgets folders and decisions. Touches no file. */
  reset(): Promise<Snapshot>;
  confirmRemoval(itemIds: string[]): Promise<RemovalReport>;
  openTrash(): Promise<boolean>;
  readText(itemId: string): Promise<string>;
  exactDuplicates(itemIds: string[]): Promise<string[][]>;
  fingerprints(itemIds: string[]): Promise<Record<string, ImageFingerprint>>;
  saveFingerprint(itemId: string, fingerprint: ImageFingerprint): Promise<void>;
  fileUrl(itemId: string): string;
  onScanProgress(listener: (found: number) => void): () => void;
}
