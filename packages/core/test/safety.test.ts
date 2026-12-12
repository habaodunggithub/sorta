import { describe, expect, it } from 'vitest';
import {
  checkIdentity,
  extensionOf,
  folderRejection,
  foldersOverlap,
  formatDate,
  formatSize,
  kindOfExtension,
  type FileIdentity,
} from '../src';

const identity: FileIdentity = { size: 1, mtimeNs: '100', ino: '7', dev: '1' };

describe('file identity', () => {
  it('detects missing and changed files', () => {
    expect(checkIdentity(identity, identity)).toBe('ok');
    expect(checkIdentity(identity, null)).toBe('missing');
    expect(checkIdentity(identity, { ...identity, mtimeNs: '101' })).toBe('stale');
    expect(checkIdentity(identity, { ...identity, ino: '8' })).toBe('stale');
  });
});

describe('folder protection', () => {
  it.each(['/', '/home', '/etc', '/usr/share', '/run/user/1000', '/home/u/.config', '/x/.git'])(
    'rejects %s',
    (path) => expect(folderRejection(path)).not.toBeNull(),
  );

  it.each(['/home/u', '/home/u/Downloads', '/run/media/u/USB', '/mnt/data/usr'])(
    'allows %s',
    (path) => expect(folderRejection(path)).toBeNull(),
  );

  it('detects nested folders but not shared prefixes', () => {
    expect(foldersOverlap('/a/b', '/a/b/c')).toBe(true);
    expect(foldersOverlap('/a/b', '/a/bc')).toBe(false);
  });
});

describe('labels', () => {
  it('formats sizes and dates like the design', () => {
    expect(formatSize(4.2 * 1024 * 1024)).toBe('4.2 MB');
    expect(formatSize(20 * 1024)).toBe('20 KB');
    expect(formatSize(1.5 * 1024 ** 3)).toBe('1.50 GB');
    expect(formatDate(new Date(2026, 11, 8).getTime())).toBe('08 Dec 2026');
  });

  it('classifies by extension', () => {
    expect(kindOfExtension(extensionOf('Trip.MP4'))).toBe('video');
    expect(extensionOf('.hidden')).toBe('');
    expect(kindOfExtension('xyz')).toBe('unknown');
  });
});
