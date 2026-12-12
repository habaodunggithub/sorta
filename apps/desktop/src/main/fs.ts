import type { BigIntStats } from 'node:fs';
import { lstat, realpath } from 'node:fs/promises';
import { dirname, sep } from 'node:path';
import type { FileIdentity } from '@sorta/core';

export const identityOf = (stats: BigIntStats): FileIdentity => ({
  size: Number(stats.size),
  mtimeNs: String(stats.mtimeNs),
  ino: String(stats.ino),
  dev: String(stats.dev),
});

export const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException).code === 'ENOENT' ||
  (error as NodeJS.ErrnoException).code === 'ENOTDIR';

/** lstat that returns null for a path that no longer exists. Never follows links. */
export async function statIfPresent(path: string): Promise<BigIntStats | null> {
  try {
    return await lstat(path, { bigint: true });
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/**
 * True if `path` is still really below `root`: neither the root nor any directory
 * on the way has been swapped for a symbolic link.
 */
export async function isContained(root: string, path: string): Promise<boolean> {
  try {
    const [realRoot, realParent] = await Promise.all([realpath(root), realpath(dirname(path))]);
    // A network share's root already ends with a separator.
    const below = root.endsWith(sep) ? root : root + sep;
    return realRoot === root && (realParent === root || realParent.startsWith(below));
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}
