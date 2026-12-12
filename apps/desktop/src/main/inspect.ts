import { open, lstat, type FileHandle } from 'node:fs/promises';
import { basename, relative, sep } from 'node:path';
import { readZipDirectory, MAX_LISTED_ENTRIES } from '@sorta/core';
import type { ContainerEntry, Listing } from '@sorta/ui/api';
import { walk } from './walk';

/** The contents of a folder, without hidden entries or links. */
export async function listFolder(root: string): Promise<Listing> {
  const entries: ContainerEntry[] = [];
  const full = new AbortController();
  let skipped = false;
  try {
    await walk(
      root,
      {
        visit: (path, _name, stats) => {
          const directory = stats.isDirectory();
          entries.push({
            path: relative(root, path).split(sep).join('/'),
            size: directory ? 0 : Number(stats.size),
            directory,
          });
          if (entries.length >= MAX_LISTED_ENTRIES) full.abort();
        },
        skip: () => (skipped = true),
      },
      full.signal,
    );
  } catch (error) {
    if (!full.signal.aborted) throw error;
  }
  const notes = [
    skipped && 'Hidden items and links are not listed.',
    full.signal.aborted &&
      `Only the first ${MAX_LISTED_ENTRIES.toLocaleString('en')} entries are listed.`,
  ];
  return {
    name: basename(root),
    type: 'folder',
    entries,
    note: notes.filter(Boolean).join(' '),
  };
}

async function read(file: FileHandle, position: number, length: number): Promise<Uint8Array> {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await file.read(buffer, 0, length, position);
  return buffer.subarray(0, bytesRead);
}

export async function listZip(path: string): Promise<Listing> {
  const listing: Listing = { name: basename(path), type: 'zip', entries: [], note: '' };
  if (!(await lstat(path)).isFile()) return { ...listing, note: 'Not a regular file.' };
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    listing.entries = await readZipDirectory((at, length) => read(file, at, length), size);
    listing.note = 'Directory metadata only; nothing is extracted.';
  } catch (error) {
    listing.note = error instanceof Error ? error.message : 'Unable to read ZIP.';
  } finally {
    await file.close();
  }
  return listing;
}
