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

/** `C:\…` or `\\server\share\…`. Anything else is read as a POSIX path. */
const WINDOWS_PATH = /^(?:[a-z]:[\\/]|\\\\)/i;

/** Folders at the top of a Windows drive that hold the system or installed programs. */
const WINDOWS_ROOTS = new Set([
  '$recycle.bin',
  '$winreagent',
  '$windows.~bt',
  '$windows.~ws',
  'boot',
  'msocache',
  'perflogs',
  'program files',
  'program files (x86)',
  'programdata',
  'recovery',
  'system volume information',
  'windows',
  'windows.old',
]);

const TOO_BROAD = 'This folder is too broad. Choose a folder inside it.';
const SYSTEM = 'System folders cannot be added.';
const HIDDEN = 'Hidden folders cannot be added.';

/** One spelling per folder: Windows ignores case and takes either separator. */
const comparable = (path: string) =>
  WINDOWS_PATH.test(path) ? path.replaceAll('\\', '/').toLowerCase().replace(/\/+$/, '') : path;

const isInside = (path: string, parent: string) => path === parent || path.startsWith(`${parent}/`);

function windowsRejection(path: string): string | null {
  // Device paths reach around the ordinary names checked here.
  if (/^\/\/[.?]\//.test(path)) return SYSTEM;
  if (/^[a-z]:$/.test(path)) return TOO_BROAD;
  const [drive, top = '', user = '', below] = path.split('/');
  if (drive) {
    if (WINDOWS_ROOTS.has(top)) return SYSTEM;
    if (top === 'users') {
      if (!user) return TOO_BROAD;
      if (user === 'default' || user === 'all users') return SYSTEM;
      // Where applications keep their data; Windows hides it.
      if (below === 'appdata') return HIDDEN;
    }
  }
  return path.split('/').some(isHidden) ? HIDDEN : null;
}

/** Why a folder may not be added, or null if it may. Expects a resolved absolute path. */
export function folderRejection(path: string): string | null {
  if (WINDOWS_PATH.test(path)) return windowsRejection(comparable(path));
  if (path === '/' || path === '/home' || path === '/run') return TOO_BROAD;
  const system =
    SYSTEM_ROOTS.some((root) => isInside(path, root)) ||
    // Removable drives are mounted under /run/media.
    (isInside(path, '/run') && !isInside(path, '/run/media'));
  if (system) return SYSTEM;
  if (path.split('/').some(isHidden)) return HIDDEN;
  return null;
}

/** True when one folder is the other, or contains it. */
export function foldersOverlap(a: string, b: string): boolean {
  const [first, second] = [comparable(a), comparable(b)];
  return isInside(first, second) || isInside(second, first);
}
