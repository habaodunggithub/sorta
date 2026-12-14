import { realpath, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import {
  extensionOf,
  folderRejection,
  foldersOverlap,
  kindOfExtension,
  type DataItem,
  type FolderRules,
} from '@sorta/core';
import type { AddFolderResult, Folder, ScanProgress, Snapshot } from '@sorta/ui/api';
import type { FolderRecord, ItemRecord, Store } from './db';
import { isInHiddenFolder as isInMacHiddenFolder } from './macos/hidden';
import { countFiles, scanFolder } from './scanner';
import { isInHiddenFolder as isInWindowsHiddenFolder } from './windows/hidden';

const PROGRESS_STEP = 100;

export class Library {
  private readonly unavailable = new Set<string>();
  /** Cloud-only files each folder left out at its last scan. */
  private readonly cloudOnly = new Map<string, number>();
  private abort?: AbortController;
  private readonly rules: FolderRules;

  constructor(
    private readonly store: Store,
    private readonly onProgress: (progress: ScanProgress) => void = () => {},
    private readonly platform: NodeJS.Platform = process.platform,
  ) {
    this.rules = platform === 'darwin' ? 'mac' : 'default';
  }

  /** Stops the running scan. Folders not finished keep what was known about them. */
  cancel(): void {
    this.abort?.abort();
  }

  /** false when the scan was cancelled. */
  private async scan(folders: FolderRecord[]): Promise<boolean> {
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    const { signal } = abort;
    try {
      let total = 0;
      for (const folder of folders) total += await countFiles(folder.path, signal);
      let found = 0;
      const onFile = () => {
        found += 1;
        if (found % PROGRESS_STEP === 0) this.onProgress({ found, total });
      };
      this.onProgress({ found, total });
      for (const folder of folders) await this.scanOne(folder, { signal, onFile });
      return true;
    } catch (error) {
      if (signal.aborted) return false;
      throw error;
    }
  }

  private async scanOne(
    folder: FolderRecord,
    options: { signal: AbortSignal; onFile: () => void },
  ): Promise<void> {
    try {
      // A root replaced by a link must not redirect the scan somewhere else.
      if ((await realpath(folder.path)) !== folder.path) throw new Error('moved');
      let cloudOnly = 0;
      const files = await scanFolder(folder.path, {
        ...options,
        cloudFiles: folder.cloudFiles === 'download' ? 'download' : 'leave',
        onCloudOnly: () => (cloudOnly += 1),
        platform: this.platform,
      });
      this.cloudOnly.set(folder.id, cloudOnly);
      this.unavailable.delete(folder.id);
      this.store.syncFolder(folder.id, files);
    } catch (error) {
      if (options.signal.aborted) throw error;
      // Keep the old rows and decisions: the drive may simply be unplugged.
      this.unavailable.add(folder.id);
    }
  }

  /** Scans one folder again, or all of them. */
  async rescan(folderId?: string): Promise<Snapshot> {
    const folders = this.store.folders().filter((f) => !folderId || f.id === folderId);
    await this.scan(folders);
    return this.snapshot();
  }

  async addFolder(chosen: string): Promise<AddFolderResult> {
    let path: string;
    try {
      path = await realpath(chosen);
      if (!(await stat(path)).isDirectory()) {
        return { status: 'rejected', reason: 'Choose a folder, not a file.' };
      }
    } catch {
      return { status: 'rejected', reason: 'This folder cannot be opened.' };
    }
    const rejection = folderRejection(path, this.rules);
    if (rejection) return { status: 'rejected', reason: rejection };
    // Windows and Mac: hidden by attribute or flag rather than by name.
    const hidden =
      this.platform === 'win32'
        ? await isInWindowsHiddenFolder(path)
        : this.platform === 'darwin' && (await isInMacHiddenFolder(path));
    if (hidden) {
      return { status: 'rejected', reason: 'Hidden folders cannot be added.' };
    }
    if (this.store.folders().some((f) => foldersOverlap(f.path, path, this.rules))) {
      return { status: 'rejected', reason: 'This folder overlaps one you already added.' };
    }
    const folder = this.store.addFolder(path);
    if (!(await this.scan([folder]))) {
      this.store.removeFolder(folder.id);
      return { status: 'cancelled' };
    }
    return { status: 'added', folderId: folder.id, snapshot: this.snapshot() };
  }

  removeFolder(id: string): Snapshot {
    this.store.removeFolder(id);
    this.unavailable.delete(id);
    this.cloudOnly.delete(id);
    return this.snapshot();
  }

  /** The user's answer about a folder's cloud-only files. Showing them needs a new scan. */
  async setCloudFiles(id: string, download: boolean): Promise<Snapshot> {
    if (!this.store.folders().some((f) => f.id === id)) return this.snapshot();
    this.store.setCloudFiles(id, download ? 'download' : 'leave');
    return download ? this.rescan(id) : this.snapshot();
  }

  snapshot(): Snapshot {
    const folders: Folder[] = this.store.folders().map((f) => ({
      id: f.id,
      path: f.path,
      name: basename(f.path) || f.path,
      available: !this.unavailable.has(f.id),
      subfolders: f.subfolders,
      ...(f.cloudFiles === null &&
        (this.cloudOnly.get(f.id) ?? 0) > 0 && {
          cloudOnly: this.cloudOnly.get(f.id),
        }),
    }));
    const items = this.store
      .items()
      .filter((item) => !this.unavailable.has(item.folderId))
      .map(toDataItem);
    return { folders, items, session: this.store.session() };
  }
}

function toDataItem(record: ItemRecord): DataItem {
  const directory = record.tree !== null;
  const ext = directory ? '' : extensionOf(record.name);
  return {
    id: record.id,
    folderId: record.folderId,
    name: record.name,
    ext,
    kind: directory ? 'folder' : kindOfExtension(ext),
    size: record.size,
    modifiedMs: record.modifiedMs,
    relativePath: record.relativePath,
    ...(record.partial && { partial: true }),
  };
}
