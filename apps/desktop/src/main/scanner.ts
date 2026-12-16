import type { BigIntStats } from 'node:fs';
import { lstat, opendir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { isHidden } from '@sorta/core';
import type { ScannedFile } from './db';
import { identityOf } from './fs';
import { tooLong, treeDigest, treeLine, walk } from './walk';

export interface ScanOptions {
  signal?: AbortSignal;
  onFile?: () => void;
  /** Files kept only in the cloud: listed, or left out until the user says. */
  cloudFiles?: 'download' | 'leave';
  /** Called for each cloud-only file left out. */
  onCloudOnly?: () => void;
  platform?: NodeJS.Platform;
}

/**
 * A file that iCloud Drive or another cloud service keeps only online. The Mac
 * lists it at its full size with no data on the disk; reading it downloads it.
 * Checking needs only lstat, which never downloads anything.
 */
export const isCloudOnly = (stats: BigIntStats, platform: NodeJS.Platform = process.platform) =>
  platform === 'darwin' && stats.isFile() && stats.size > 0n && stats.blocks === 0n;

/** How many files a scan will visit, for its progress bar. */
export async function countFiles(root: string, signal?: AbortSignal): Promise<number> {
  let count = 0;
  const pending = [root];
  for (let dir = pending.pop(); dir; dir = pending.pop()) {
    try {
      for await (const entry of await opendir(dir)) {
        signal?.throwIfAborted();
        if (isHidden(entry.name)) continue;
        const path = join(dir, entry.name);
        // A cloud file or folder lists as a link on Windows; lstat tells them apart.
        const kind = entry.isSymbolicLink() ? await lstat(path).catch(() => null) : entry;
        if (kind?.isDirectory()) pending.push(path);
        else if (kind?.isFile()) count += 1;
      }
    } catch (error) {
      if (signal?.aborted) throw error;
      // The scan itself reports what cannot be read.
    }
  }
  return count;
}

interface Entry {
  /** "/" separated, below the root. */
  path: string;
  line: string;
  bytes: number;
  modifiedMs: number;
}

/** Index of the first entry whose path is not below `path`, sorted. */
function firstAtOrAfter(entries: readonly Entry[], path: string): number {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (entries[middle]!.path < path) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * Lists every visible file in a folder, plus each folder below it as an entry
 * of its own. A folder of which something was left out is marked partial: it
 * can be looked into, never moved whole.
 */
export async function scanFolder(root: string, options: ScanOptions = {}): Promise<ScannedFile[]> {
  const found: ScannedFile[] = [];
  const entries: Entry[] = [];
  const folders = new Map<string, { stats: BigIntStats; complete: boolean }>();
  const relativeTo = (path: string) => relative(root, path).split(sep).join('/');
  /** Leaves out of the offer every folder above this path. */
  const spoilAbove = (path: string) => {
    const parts = path.split('/');
    for (let depth = 1; depth < parts.length; depth += 1) {
      const folder = folders.get(parts.slice(0, depth).join('/'));
      if (folder) folder.complete = false;
    }
  };

  const platform = options.platform ?? process.platform;
  const skip = (path: string) => {
    const relativePath = relativeTo(path);
    const folder = folders.get(relativePath);
    if (folder) folder.complete = false;
    spoilAbove(relativePath);
  };

  await walk(
    root,
    {
      visit: (path, name, stats) => {
        // Left out like a hidden file: nothing reads it, and its folders are not moved whole.
        if (options.cloudFiles !== 'download' && isCloudOnly(stats, platform)) {
          options.onCloudOnly?.();
          skip(path);
          return;
        }
        const relativePath = relativeTo(path);
        const directory = stats.isDirectory();
        entries.push({
          path: relativePath,
          line: treeLine(stats),
          bytes: directory ? 0 : Number(stats.size),
          modifiedMs: Number(stats.mtimeMs),
        });
        if (tooLong(path)) spoilAbove(relativePath);
        if (directory) {
          folders.set(relativePath, { stats, complete: true });
          return;
        }
        found.push({
          ...identityOf(stats),
          path,
          relativePath,
          name,
          modifiedMs: Number(stats.mtimeMs),
          tree: null,
          partial: false,
        });
        options.onFile?.();
      },
      skip,
    },
    options.signal,
    platform,
  );

  // What lies below one folder is a contiguous run of paths once they are sorted.
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const [relativePath, folder] of folders) {
    const prefix = `${relativePath}/`;
    const lines: string[] = [];
    let bytes = 0;
    let modifiedMs = Number(folder.stats.mtimeMs);
    for (let at = firstAtOrAfter(entries, prefix); at < entries.length; at += 1) {
      const entry = entries[at]!;
      if (!entry.path.startsWith(prefix)) break;
      // The same lines `inspectTree` makes, so the folder can be checked again before it moves.
      lines.push(`${entry.path.slice(prefix.length)}${entry.line}`);
      bytes += entry.bytes;
      modifiedMs = Math.max(modifiedMs, entry.modifiedMs);
    }
    found.push({
      ...identityOf(folder.stats),
      size: bytes,
      path: join(root, ...relativePath.split('/')),
      relativePath,
      name: relativePath.split('/').at(-1)!,
      modifiedMs,
      tree: treeDigest(lines),
      partial: !folder.complete,
    });
  }
  return found;
}
