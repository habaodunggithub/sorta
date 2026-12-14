import { createHash } from 'node:crypto';
import type { BigIntStats } from 'node:fs';
import { lstat, opendir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { isHidden, isMacPackage, type FileIdentity } from '@sorta/core';
import { identityOf } from './fs';
import { hiddenBelow } from './macos/hidden';
import { hiddenNames } from './windows/hidden';
import { MAX_PATH } from './windows/recycleBin';

const PASSED_OVER = ['EACCES', 'EPERM', 'ENOENT'];

export interface Visitor {
  /** Every visible file and directory below the root, parents before children. */
  visit(path: string, name: string, stats: BigIntStats): void;
  /** Something that is there but was left out: hidden, a link, unreadable, another drive. */
  skip?(path: string): void;
}

/**
 * Walks a directory without following links or leaving its file system. On a
 * Mac, apps and libraries such as the Photos library are left out like hidden
 * folders: what is inside belongs to them.
 */
export async function walk(
  root: string,
  visitor: Visitor,
  signal?: AbortSignal,
  platform: NodeJS.Platform = process.platform,
): Promise<void> {
  const device = (await lstat(root, { bigint: true })).dev;
  const mac = platform === 'darwin';
  // A Mac's flags are read for the whole tree at once; Windows asks per directory.
  const flagged = mac ? await hiddenBelow(root) : null;
  const pending = [root];
  for (let dir = pending.pop(); dir; dir = pending.pop()) {
    try {
      const hidden = flagged ? flagged(dir) : await hiddenNames(dir);
      for await (const entry of await opendir(dir)) {
        signal?.throwIfAborted();
        const path = join(dir, entry.name);
        if (isHidden(entry.name) || hidden.has(entry.name)) {
          visitor.skip?.(path);
          continue;
        }
        // lstat, not the listing, says what this is: a cloud file lists as a link on Windows.
        const stats = await lstat(path, { bigint: true }).catch(() => null);
        const leftOut =
          !stats ||
          stats.dev !== device ||
          !(stats.isFile() || stats.isDirectory()) ||
          (mac && stats.isDirectory() && isMacPackage(entry.name));
        if (leftOut) {
          visitor.skip?.(path);
          continue;
        }
        if (stats.isDirectory()) pending.push(path);
        visitor.visit(path, entry.name, stats);
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (dir === root || !PASSED_OVER.includes(code ?? '')) throw error;
      visitor.skip?.(dir);
    }
  }
}

export interface TreeSummary {
  identity: FileIdentity;
  /** Changes when anything below the directory is added, removed, edited or replaced. */
  tree: string;
  modifiedMs: number;
}

/** A folder is not moved whole when the Recycle Bin could not name all of it. */
export const tooLong = (path: string) => process.platform === 'win32' && path.length >= MAX_PATH;

/**
 * What a directory's digest records of one entry below it, after its "/" separated
 * path from that directory. Sorting these lines sorts them by that path.
 */
export function treeLine(stats: BigIntStats): string {
  const directory = stats.isDirectory();
  const size = directory ? 0n : stats.size;
  return `\0${directory ? 'd' : 'f'}\0${size}\0${stats.mtimeNs}\0${stats.ino}\n`;
}

/** The digest of a directory from its lines, which are sorted in place. */
export function treeDigest(lines: string[]): string {
  const hash = createHash('sha256');
  for (const line of lines.sort()) hash.update(line);
  return hash.digest('hex');
}

/** Collects what identifies a whole directory, from the same walk that lists it. */
export class TreeTally {
  private readonly lines: string[] = [];
  private bytes = 0;
  private modifiedMs: number;
  private complete = true;

  constructor(
    private readonly root: string,
    private readonly stats: BigIntStats,
  ) {
    this.modifiedMs = Number(stats.mtimeMs);
  }

  add(path: string, stats: BigIntStats): void {
    if (tooLong(path)) this.spoil();
    const name = relative(this.root, path).split(sep).join('/');
    this.lines.push(`${name}${treeLine(stats)}`);
    this.bytes += stats.isDirectory() ? 0 : Number(stats.size);
    this.modifiedMs = Math.max(this.modifiedMs, Number(stats.mtimeMs));
  }

  spoil(): void {
    this.complete = false;
  }

  /** null when something inside could not be accounted for. */
  summary(): TreeSummary | null {
    if (!this.complete) return null;
    return {
      identity: { ...identityOf(this.stats), size: this.bytes },
      tree: treeDigest(this.lines),
      modifiedMs: this.modifiedMs,
    };
  }
}

/**
 * Summary of a directory as it is now. null when it holds anything Sorta must not
 * move along with it: hidden files, links, other drives or unreadable parts.
 */
export async function inspectTree(path: string): Promise<TreeSummary | null> {
  const tally = new TreeTally(path, await lstat(path, { bigint: true }));
  await walk(path, {
    visit: (child, _name, stats) => tally.add(child, stats),
    skip: () => tally.spoil(),
  });
  return tally.summary();
}
