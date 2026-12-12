import { realpath, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { extensionOf, folderRejection, foldersOverlap, kindOfExtension } from '@sorta/core';
import type { AddFolderResult, Folder, Snapshot } from '../shared/api';
import type { FolderRecord, ItemRecord, ScannedFile, Store } from './db';
import { scanFolder } from './scanner';

const PROGRESS_STEP = 200;

export class Library {
  private readonly unavailable = new Set<string>();

  constructor(
    private readonly store: Store,
    private readonly onProgress: (found: number) => void = () => {},
  ) {}

  private async scan(folder: FolderRecord): Promise<void> {
    const files: ScannedFile[] = [];
    try {
      // A root replaced by a link must not redirect the scan somewhere else.
      if ((await realpath(folder.path)) !== folder.path) throw new Error('moved');
      for await (const file of scanFolder(folder.path)) {
        files.push(file);
        if (files.length % PROGRESS_STEP === 0) this.onProgress(files.length);
      }
    } catch {
      // Keep the old rows and decisions: the drive may simply be unplugged.
      this.unavailable.add(folder.id);
      return;
    }
    this.unavailable.delete(folder.id);
    this.store.syncFolder(folder.id, files);
  }

  async rescan(): Promise<Snapshot> {
    for (const folder of this.store.folders()) await this.scan(folder);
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
    const rejection = folderRejection(path);
    if (rejection) return { status: 'rejected', reason: rejection };
    if (this.store.folders().some((f) => foldersOverlap(f.path, path))) {
      return { status: 'rejected', reason: 'This folder overlaps one you already added.' };
    }
    const folder = this.store.addFolder(path);
    await this.scan(folder);
    return { status: 'added', folderId: folder.id, snapshot: this.snapshot() };
  }

  snapshot(): Snapshot {
    const folders: Folder[] = this.store.folders().map((f) => ({
      id: f.id,
      path: f.path,
      name: basename(f.path),
      available: !this.unavailable.has(f.id),
    }));
    const items = this.store
      .items()
      .filter((item) => !this.unavailable.has(item.folderId))
      .map(toDataItem);
    return { folders, items, session: this.store.session() };
  }
}

function toDataItem(record: ItemRecord) {
  const ext = extensionOf(record.name);
  return {
    id: record.id,
    folderId: record.folderId,
    name: record.name,
    ext,
    kind: kindOfExtension(ext),
    size: record.size,
    modifiedMs: record.modifiedMs,
    relativePath: record.relativePath,
  };
}
