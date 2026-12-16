import type { FileIdentity } from '@sorta/core';
import type { ContainerEntry, ScanProgress } from '@sorta/ui/api';
import type { Native } from './native';

/** What Android currently lets Sorta do. */
export interface DeviceState {
  media: 'full' | 'partial' | 'none';
  /** "All files access": documents can be listed and moved to Trash. */
  allFiles: boolean;
  /** False when the app was built without that permission. */
  canAskAllFiles: boolean;
}

export interface ScanSource {
  id: string;
  kind: 'media' | 'tree';
  volume: string;
  /** Below the volume, without a leading or trailing "/". Empty for the whole library. */
  path: string;
  treeUri?: string;
}

export interface ScannedFile extends FileIdentity {
  id: string;
  name: string;
  /** Below the source. */
  relativePath: string;
  modifiedMs: number;
  /** 0 when not a picture or video. */
  width: number;
  height: number;
  volume: string;
  /** Below the volume. */
  directory: string;
}

export type ScanResult =
  | { cancelled: true }
  | { cancelled: false; sources: { id: string; available: boolean; files: ScannedFile[] }[] };

export type PickedFolder =
  { treeUri: string; volume: string; path: string; name: string } | { problem: string };

export type TrashStatus =
  'trashed' | 'changed' | 'missing' | 'outside' | 'unsupported' | 'access' | 'declined' | 'failed';

export interface TrashRequest {
  id: string;
  expected: FileIdentity;
  /** Directory the file must still be inside; empty for the whole library. */
  folder: string;
}

export interface TrashResult {
  id: string;
  status: TrashStatus;
  /** The file as it is now, when it changed. */
  identity?: FileIdentity;
}

export interface PickedContainer {
  name: string;
  /** For a ZIP: read its directory through this. */
  handle?: string;
  entries?: ContainerEntry[];
  note?: string;
}

/** The phone's side: Bridge.kt on Android, Bridge.swift on iOS. */
export function nativeDevice(native: Native) {
  return {
    state: () => native.call<DeviceState>('state'),
    requestAccess: () => native.call<DeviceState['media']>('requestAccess'),
    requestAllFiles: () => native.call<DeviceState>('requestAllFiles'),
    /** iOS names its albums; Android's are folders, named by their path. */
    albums: () =>
      native.call<{ volume: string; path: string; count: number; name?: string }[]>('albums'),
    pickFolder: () => native.call<PickedFolder | null>('pickFolder'),
    releaseFolder: (treeUri: string) => native.call<null>('releaseFolder', { treeUri }),
    /** Drops what the native side knows about a source's files. */
    forget: (sourceId: string) => native.call<null>('forget', { sourceId }),
    scan: (sources: ScanSource[]) => native.call<ScanResult>('scan', { sources }),
    cancelScan: () => native.call<null>('cancelScan'),
    canTrash: (ids: string[]) =>
      native.call<Record<string, 'yes' | 'access' | 'no'>>('canTrash', { ids }),
    trash: (items: TrashRequest[]) => native.call<TrashResult[]>('trash', { items }),
    text: (id: string, limit: number) => native.call<string>('text', { id, limit }),
    sha256: (id: string) => native.call<string | null>('sha256', { id }),
    fileSize: (handle: string) => native.call<number>('fileSize', { handle }),
    /** Base64. */
    readRange: (handle: string, offset: number, length: number) =>
      native.call<string>('readRange', { handle, offset, length }),
    pickContainer: (type: 'folder' | 'zip') =>
      native.call<PickedContainer | null>('pickContainer', { type }),
    open: (id: string) => native.call<string | null>('open', { id }),
    reveal: (id: string) => native.call<boolean>('reveal', { id }),
    clearCache: () => native.call<null>('clearCache'),
    theme: (dark: boolean) => native.call<null>('theme', { dark }),
    haptic: () => native.call<null>('haptic'),
    exit: () => native.call<null>('exit'),
    onScanProgress: (listener: (progress: ScanProgress) => void) =>
      native.on('scanProgress', listener),
    onRemovalProgress: (listener: (done: number, total: number) => void) =>
      native.on<{ done: number; total: number }>('removalProgress', ({ done, total }) =>
        listener(done, total),
      ),
    onBack: (listener: () => void) => native.on('back', listener),
  };
}

export type Device = ReturnType<typeof nativeDevice>;
