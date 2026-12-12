/** Enough to notice that a file was edited or replaced since it was reviewed. */
export interface FileIdentity {
  size: number;
  /** Nanoseconds, as a string to keep full precision. */
  mtimeNs: string;
  ino: string;
  dev: string;
}

export type IdentityCheck = 'ok' | 'missing' | 'stale';

export function checkIdentity(expected: FileIdentity, actual: FileIdentity | null): IdentityCheck {
  if (!actual) return 'missing';
  const same =
    expected.size === actual.size &&
    expected.mtimeNs === actual.mtimeNs &&
    expected.ino === actual.ino &&
    expected.dev === actual.dev;
  return same ? 'ok' : 'stale';
}

/** Types a system may run or install instead of showing. */
const RUNNABLE = new Set(
  (
    'aab apk apkm apks appimage bat bin cmd com deb desktop dex exe flatpakref jar lnk msi ' +
    'ps1 rpm run scr sh so vbs xapk'
  ).split(' '),
);

/** True for programs and scripts by their extension, which Sorta must never start. */
export const isRunnableName = (name: string): boolean =>
  RUNNABLE.has(name.slice(name.lastIndexOf('.') + 1).toLowerCase()) && name.includes('.');

export const isHidden = (name: string): boolean => name.startsWith('.');

const SYSTEM_ROOTS = [
  '/bin',
  '/boot',
  '/dev',
  '/etc',
  '/lib',
  '/lib64',
  '/opt',
  '/proc',
  '/root',
  '/sbin',
  '/srv',
  '/sys',
  '/usr',
  '/var',
];

const isInside = (path: string, parent: string) => path === parent || path.startsWith(`${parent}/`);

/** Why a folder may not be added, or null if it may. Expects a resolved POSIX path. */
export function folderRejection(path: string): string | null {
  if (path === '/' || path === '/home' || path === '/run') {
    return 'This folder is too broad. Choose a folder inside it.';
  }
  const system =
    SYSTEM_ROOTS.some((root) => isInside(path, root)) ||
    // Removable drives are mounted under /run/media.
    (isInside(path, '/run') && !isInside(path, '/run/media'));
  if (system) return 'System folders cannot be added.';
  if (path.split('/').some(isHidden)) return 'Hidden folders cannot be added.';
  return null;
}

/** True when one folder is the other, or contains it. */
export const foldersOverlap = (a: string, b: string): boolean => isInside(a, b) || isInside(b, a);
