import { lstat, opendir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { isHidden } from '@sorta/core';
import type { ScannedFile } from './db';
import { identityOf } from './fs';

/**
 * Walks a folder. Skips hidden entries, symbolic links, special files and other
 * file systems mounted inside it. Unreadable directories are passed over.
 */
export async function* scanFolder(root: string): AsyncGenerator<ScannedFile> {
  const device = (await lstat(root, { bigint: true })).dev;
  const pending = [root];
  for (let dir = pending.pop(); dir; dir = pending.pop()) {
    try {
      for await (const entry of await opendir(dir)) {
        if (isHidden(entry.name) || !(entry.isFile() || entry.isDirectory())) continue;
        const path = join(dir, entry.name);
        const stats = await lstat(path, { bigint: true }).catch(() => null);
        if (!stats || stats.dev !== device) continue;
        if (stats.isDirectory()) pending.push(path);
        else if (stats.isFile()) {
          yield {
            ...identityOf(stats),
            path,
            relativePath: relative(root, path),
            name: entry.name,
            modifiedMs: Number(stats.mtimeMs),
          };
        }
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (dir === root || !['EACCES', 'EPERM', 'ENOENT'].includes(code ?? '')) throw error;
    }
  }
}
