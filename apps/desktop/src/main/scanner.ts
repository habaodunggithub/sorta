import { lstat, opendir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { isHidden } from '@sorta/core';
import type { ScannedFile } from './db';
import { identityOf } from './fs';
import { TreeTally, walk } from './walk';

export interface ScanOptions {
  signal?: AbortSignal;
  onFile?: () => void;
}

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

/**
 * Lists every visible file in a folder, plus its direct subfolders as entries of
 * their own. A subfolder is only offered when all of it could be accounted for.
 */
export async function scanFolder(root: string, options: ScanOptions = {}): Promise<ScannedFile[]> {
  const found: ScannedFile[] = [];
  const subfolders = new Map<string, TreeTally>();
  const topOf = (path: string) => join(root, relative(root, path).split(sep)[0]!);
  const relativeTo = (path: string) => relative(root, path).split(sep).join('/');

  await walk(
    root,
    {
      visit: (path, name, stats) => {
        const top = topOf(path);
        if (stats.isDirectory()) {
          if (path === top) subfolders.set(path, new TreeTally(path, stats));
          else subfolders.get(top)?.add(path, stats);
          return;
        }
        subfolders.get(top)?.add(path, stats);
        found.push({
          ...identityOf(stats),
          path,
          relativePath: relativeTo(path),
          name,
          modifiedMs: Number(stats.mtimeMs),
          tree: null,
        });
        options.onFile?.();
      },
      skip: (path) => subfolders.get(topOf(path))?.spoil(),
    },
    options.signal,
  );

  for (const [path, tally] of subfolders) {
    const summary = tally.summary();
    if (!summary) continue;
    const name = relativeTo(path);
    found.push({
      ...summary.identity,
      path,
      relativePath: name,
      name,
      modifiedMs: summary.modifiedMs,
      tree: summary.tree,
    });
  }
  return found;
}
