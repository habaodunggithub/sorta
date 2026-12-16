import { execFile } from 'node:child_process';
import { basename, dirname, join, parse, sep } from 'node:path';
import { isMacPackage, MAC_PACKAGE_TYPES } from '@sorta/core';

// A Mac also hides files with a flag (`chflags hidden`), which Node cannot read.
// Full paths: a program found on PATH could be another one.
const FIND = '/usr/bin/find';
const STAT = '/usr/bin/stat';
/** UF_HIDDEN in <sys/stat.h>. */
const HIDDEN_FLAG = 0x8000;
/** find exits with 1 when it could not read part of the tree, and still lists the rest. */
const PARTLY_READ = 1;

export type HiddenIn = (directory: string) => ReadonlySet<string>;

const NONE: ReadonlySet<string> = new Set();

/** Groups the NUL separated paths find printed by their directory. */
export function groupByDirectory(output: string): HiddenIn {
  const hidden = new Map<string, Set<string>>();
  for (const path of output.split('\0')) {
    if (!path) continue;
    const directory = dirname(path);
    let names = hidden.get(directory);
    if (!names) hidden.set(directory, (names = new Set()));
    names.add(basename(path));
  }
  return (directory) => hidden.get(directory) ?? NONE;
}

/**
 * The arguments that make find print, below a root, every entry the Mac hides
 * by flag. It does not go where the walk will not: other disks, names starting
 * with a dot, hidden folders and packages.
 */
export function findArguments(root: string): string[] {
  const packages = MAC_PACKAGE_TYPES.flatMap((type, i) => [
    ...(i > 0 ? ['-o'] : []),
    '-iname',
    `*.${type}`,
  ]);
  return [
    '-x',
    root,
    '-mindepth',
    '1',
    ...['(', '-name', '.*', '-prune', ')'],
    ...['-o', '(', '-flags', '+hidden', '-print0', '-prune', ')'],
    ...['-o', '(', '-type', 'd', '(', ...packages, ')', '-prune', ')'],
  ];
}

/** Entries the Mac hides by flag below a root, by directory. */
export function hiddenBelow(root: string): Promise<HiddenIn> {
  return new Promise((resolve, reject) => {
    execFile(
      FIND,
      findArguments(root),
      { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { LC_ALL: 'C' } },
      (error, stdout) => {
        if (error && error.code !== PARTLY_READ) reject(error);
        else resolve(groupByDirectory(stdout));
      },
    );
  });
}

/** Flags of each path, in order. */
function flagsOf(paths: string[]): Promise<number[]> {
  return new Promise((resolve, reject) =>
    execFile(STAT, ['-f', '%f', '--', ...paths], { encoding: 'utf8' }, (error, stdout) => {
      const flags = stdout.split('\n').filter(Boolean).map(Number);
      if (error || flags.length !== paths.length) reject(error ?? new Error('stat'));
      else resolve(flags);
    }),
  );
}

/** True if the folder, or one it sits in, is hidden by flag or is a package. */
export async function isInHiddenFolder(path: string): Promise<boolean> {
  const { root } = parse(path);
  const parts = path.slice(root.length).split(sep).filter(Boolean);
  if (parts.some(isMacPackage)) return true;
  const ancestors = parts.map((_, i) => join(root, ...parts.slice(0, i + 1)));
  if (ancestors.length === 0) return false;
  // As on Windows, a folder that cannot be asked cannot say.
  const flags = await flagsOf(ancestors).catch(() => []);
  return flags.some((flag) => (flag & HIDDEN_FLAG) !== 0);
}
