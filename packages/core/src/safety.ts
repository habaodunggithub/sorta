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

/** Top folders of a Mac's system disk that hold the system or installed apps. */
const MAC_ROOTS = [
  '/applications',
  '/bin',
  '/cores',
  '/dev',
  '/etc',
  '/library',
  '/network',
  '/opt',
  '/private',
  '/sbin',
  '/system',
  '/tmp',
  '/usr',
  '/var',
];

/**
 * Folders a Mac shows as one file: apps, and libraries that their own app keeps,
 * such as the Photos library. A file taken out of one can break it.
 */
export const MAC_PACKAGE_TYPES: readonly string[] = (
  'app appex aplibrary band bundle component dsym fcpbundle framework imovielibrary kext ' +
  'logicx migratedphotolibrary mpkg musiclibrary photolibrary photoslibrary pkg plugin ' +
  'prefpane qlgenerator saver sparsebundle systemextension tvlibrary xpc'
).split(' ');

const MAC_PACKAGES = new Set(MAC_PACKAGE_TYPES);

/** True for a folder name a Mac treats as an app or a library rather than a folder. */
export const isMacPackage = (name: string): boolean =>
  name.includes('.') && MAC_PACKAGES.has(name.slice(name.lastIndexOf('.') + 1).toLowerCase());

const TOO_BROAD = 'This folder is too broad. Choose a folder inside it.';
const SYSTEM = 'System folders cannot be added.';
const HIDDEN = 'Hidden folders cannot be added.';
const PACKAGE = 'This is an app or a library kept by another app. It cannot be added.';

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

function macRejection(path: string): string | null {
  // A Mac's disk usually ignores case.
  const lower = path.toLowerCase().replace(/\/+$/, '') || '/';
  if (lower === '/' || lower === '/users' || lower === '/volumes') return TOO_BROAD;
  if (MAC_ROOTS.some((root) => isInside(lower, root))) return SYSTEM;
  const [, top, name = '', below] = lower.split('/');
  // Where applications keep their data; the Mac hides it.
  if (top === 'users' && below === 'library') return HIDDEN;
  // The system folders of another Mac disk.
  if (top === 'volumes' && MAC_ROOTS.some((root) => isInside(lower, `/volumes/${name}${root}`))) {
    return SYSTEM;
  }
  const parts = path.split('/');
  if (parts.some(isMacPackage)) return PACKAGE;
  return parts.some(isHidden) ? HIDDEN : null;
}

/** The rules of the system the path belongs to. */
export type FolderRules = 'mac' | 'default';

/** Why a folder may not be added, or null if it may. Expects a resolved absolute path. */
export function folderRejection(path: string, rules: FolderRules = 'default'): string | null {
  if (WINDOWS_PATH.test(path)) return windowsRejection(comparable(path));
  if (rules === 'mac') return macRejection(path);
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
export function foldersOverlap(a: string, b: string, rules: FolderRules = 'default'): boolean {
  const spell = (path: string) => (rules === 'mac' ? path.toLowerCase() : comparable(path));
  const [first, second] = [spell(a), spell(b)];
  return isInside(first, second) || isInside(second, first);
}
