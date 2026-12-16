import type { Batch, DataItem, ImageFingerprint, SessionState } from '@sorta/core';

export interface Folder {
  id: string;
  name: string;
  path: string;
  /** False when the folder cannot be read, e.g. an unplugged drive. */
  available: boolean;
  subfolders: boolean;
  /** The source is not a folder, so there are no subfolders to switch off. */
  fixedSubfolders?: boolean;
  /**
   * Files kept only in the cloud (a Mac's iCloud Drive), left out until the user
   * says whether to show them. Absent once answered.
   */
  cloudOnly?: number;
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
  /** Can be moved once the user allows access to all files (phones only). */
  needsAccess?: boolean;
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

/** A folder of the phone's media library that can be added. */
export interface Album {
  id: string;
  name: string;
  /** Below shared storage, "/" separated. */
  path: string;
  count: number;
  added: boolean;
}

export type Albums =
  /** `canShowMore`: folders with documents appear once all files are allowed. */
  { albums: Album[]; canShowMore: boolean } | { problem: string };

/** What a phone does differently. Absent on the desktop. */
export interface DeviceApi {
  /** Absent: Android. */
  system?: 'android' | 'ios';
  /** Asks for photo access, then lists the folders of the media library. */
  albums(): Promise<Albums>;
  /** Adds one folder of the library, or all photos, videos and audio for null. */
  addLibrary(albumId: string | null): Promise<AddFolderResult>;
  /** Opens the system setting that lets documents be moved to Trash. */
  requestAllFiles(): Promise<boolean>;
  /** Offers the file to other apps. Resolves to why it was not. */
  openExternally(itemId: string): Promise<string | null>;
  /** A copy of a picture no larger than a card needs. */
  cardUrl(itemId: string): string;
  /** A small picture of a photo or video. */
  thumbUrl(itemId: string): string;
  /** The system's back gesture or button. */
  onBack(listener: () => void): () => void;
  /** Leaves the app, keeping it running. */
  exit(): void;
  setDark(dark: boolean): void;
  haptic(): void;
}

export interface SortaApi {
  device?: DeviceApi;
  /** Scans one added folder again, or all of them. */
  load(folderId?: string): Promise<Snapshot>;
  cancelScan(): Promise<void>;
  addFolder(): Promise<AddFolderResult>;
  addDroppedFolder(file: File): Promise<AddFolderResult>;
  /** Stops looking at a folder. Touches no file. */
  removeFolder(folderId: string): Promise<Snapshot>;
  setSubfolders(folderId: string, on: boolean): Promise<void>;
  /** Shows a folder's cloud-only files, which downloads them as they are opened, or leaves them out. */
  setCloudFiles?(folderId: string, download: boolean): Promise<Snapshot>;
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
  /** May resolve to a corrected print, when the pixels came from a smaller copy. */
  saveFingerprint(itemId: string, fingerprint: ImageFingerprint): Promise<ImageFingerprint | void>;
  /** Contents of a scanned folder or ZIP. */
  inspectItem(itemId: string): Promise<Listing | null>;
  /** Lets the user pick any folder or ZIP to look inside, read-only. */
  inspectPick(type: Listing['type']): Promise<Listing | null>;
  fileUrl(itemId: string): string;
  onScanProgress(listener: (progress: ScanProgress) => void): () => void;
  onRemovalProgress(listener: (done: number, total: number) => void): () => void;
  /** Lets a window's own title bar follow the theme. Phones use `device.setDark`. */
  setDark?(dark: boolean): void;
}
