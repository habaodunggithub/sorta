import { open, lstat, type FileHandle } from 'node:fs/promises';
import { basename, relative, sep } from 'node:path';
import type { ContainerEntry, Listing } from '@sorta/ui/api';
import { walk } from './walk';

const MAX_ENTRIES = 50_000;
const MAX_DIRECTORY_BYTES = 32 * 1024 * 1024;
/** The end record plus the longest possible comment. */
const TAIL_BYTES = 65_557;

const END_SIGNATURE = 0x06054b50;
const ENTRY_SIGNATURE = 0x02014b50;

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
          if (entries.length >= MAX_ENTRIES) full.abort();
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
    full.signal.aborted && `Only the first ${MAX_ENTRIES.toLocaleString('en')} entries are listed.`,
  ];
  return {
    name: basename(root),
    type: 'folder',
    entries,
    note: notes.filter(Boolean).join(' '),
  };
}

async function read(file: FileHandle, position: number, length: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await file.read(buffer, 0, length, position);
  if (bytesRead !== length) throw new Error('ZIP file is truncated.');
  return buffer;
}

/** Reads the central directory only. Nothing is decompressed or written. */
async function zipEntries(file: FileHandle, size: number): Promise<ContainerEntry[]> {
  const tailSize = Math.min(size, TAIL_BYTES);
  const tailOffset = size - tailSize;
  const tail = await read(file, tailOffset, tailSize);
  let end = -1;
  for (let i = tail.length - 22; i >= 0 && end < 0; i--) {
    if (tail.readUInt32LE(i) !== END_SIGNATURE) continue;
    if (i + 22 + tail.readUInt16LE(i + 20) === tail.length) end = i;
  }
  if (end < 0) throw new Error('ZIP directory not found. File may be damaged or unsupported.');

  const count = tail.readUInt16LE(end + 10);
  const length = tail.readUInt32LE(end + 12);
  const offset = tail.readUInt32LE(end + 16);
  if (tail.readUInt16LE(end + 4) || tail.readUInt16LE(end + 6)) {
    throw new Error('Multi-volume ZIP archives are not supported.');
  }
  if (count === 0xffff || length === 0xffffffff || offset === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported yet.');
  }
  if (count > MAX_ENTRIES || length > MAX_DIRECTORY_BYTES || offset + length > tailOffset + end) {
    throw new Error('ZIP directory is too large or invalid.');
  }

  const view = await read(file, offset, length);
  const entries: ContainerEntry[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > view.length || view.readUInt32LE(at) !== ENTRY_SIGNATURE) {
      throw new Error('Invalid ZIP directory entry.');
    }
    const nameLength = view.readUInt16LE(at + 28);
    const next = at + 46 + nameLength + view.readUInt16LE(at + 30) + view.readUInt16LE(at + 32);
    if (next > view.length) throw new Error('Truncated ZIP entry.');
    const path = view.toString('utf8', at + 46, at + 46 + nameLength);
    entries.push({
      path,
      size: view.readUInt32LE(at + 24),
      compressed: view.readUInt32LE(at + 20),
      encrypted: (view.readUInt16LE(at + 8) & 1) === 1,
      directory: path.endsWith('/'),
    });
    at = next;
  }
  return entries;
}

export async function listZip(path: string): Promise<Listing> {
  const listing: Listing = { name: basename(path), type: 'zip', entries: [], note: '' };
  if (!(await lstat(path)).isFile()) return { ...listing, note: 'Not a regular file.' };
  const file = await open(path, 'r');
  try {
    listing.entries = await zipEntries(file, (await file.stat()).size);
    listing.note = 'Directory metadata only; nothing is extracted.';
  } catch (error) {
    listing.note = error instanceof Error ? error.message : 'Unable to read ZIP.';
  } finally {
    await file.close();
  }
  return listing;
}
