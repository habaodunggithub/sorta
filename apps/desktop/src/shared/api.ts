import type { Batch, DataItem, ImageFingerprint, SessionState } from '@sorta/core';

export interface Folder {
  id: string;
  name: string;
  path: string;
  /** False when the folder cannot be read, e.g. an unplugged drive. */
  available: boolean;
  subfolders: boolean;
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

export interface ScanProgress {
  found: number;
  total: number;
}

/** Why an item marked Remove cannot be moved. */
export interface Blocker {
  itemId: string;
  reason: string;
}

export interface RemovalResult {
  itemId: string;
  name: string;
  /** "changed": differs from what was reviewed, or is gone. Never touched. */
  status: 'success' | 'failed' | 'changed';
  message: string;
}

export interface RemovalReport {
  results: RemovalResult[];
  snapshot: Snapshot;
}

export interface ContainerEntry {
  /** "/" separated, relative to the container. */
  path: string;
  size: number;
  directory: boolean;
  compressed?: number;
  encrypted?: boolean;
}

export interface Listing {
  name: string;
  type: 'folder' | 'zip';
  entries: ContainerEntry[];
  /** Limits of the listing, or why it is empty. */
  note: string;
}

/** An installed application that can open a file. */
export interface AppChoice {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface SortaApi {
  /** Scans one added folder again, or all of them. */
  load(folderId?: string): Promise<Snapshot>;
  cancelScan(): Promise<void>;
  addFolder(): Promise<AddFolderResult>;
  addDroppedFolder(file: File): Promise<AddFolderResult>;
  /** Stops looking at a folder. Touches no file. */
  removeFolder(folderId: string): Promise<Snapshot>;
  setSubfolders(folderId: string, on: boolean): Promise<void>;
  commit(batch: Batch): Promise<void>;
  undo(): Promise<void>;
  /** Forgets decisions, keeping the folders. Touches no file. */
  resetSession(): Promise<Snapshot>;
  clearCache(): Promise<void>;
  preflight(itemIds: string[]): Promise<Blocker[]>;
  confirmRemoval(itemIds: string[]): Promise<RemovalReport>;
  openTrash(): Promise<boolean>;
  showInFolder(itemId: string): Promise<boolean>;
  /** Applications that can open this item, or why it may not be opened. */
  openWithApps(itemId: string): Promise<{ apps: AppChoice[] } | { problem: string }>;
  /** Resolves to a message when the item was not opened. */
  openWith(itemId: string, appId: string): Promise<string | null>;
  readText(itemId: string): Promise<string>;
  exactDuplicates(itemIds: string[]): Promise<string[][]>;
  fingerprints(itemIds: string[]): Promise<Record<string, ImageFingerprint>>;
  saveFingerprint(itemId: string, fingerprint: ImageFingerprint): Promise<void>;
  /** Contents of a scanned folder or ZIP. */
  inspectItem(itemId: string): Promise<Listing | null>;
  /** Lets the user pick any folder or ZIP to look inside, read-only. */
  inspectPick(type: Listing['type']): Promise<Listing | null>;
  fileUrl(itemId: string): string;
  onScanProgress(listener: (progress: ScanProgress) => void): () => void;
  onRemovalProgress(listener: (done: number, total: number) => void): () => void;
}
