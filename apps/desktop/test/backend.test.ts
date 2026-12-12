import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyBatch, createBatch, emptySession, undo } from '@sorta/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exactDuplicates, readText } from '../src/main/content';
import { Store } from '../src/main/db';
import { listFolder, listZip } from '../src/main/inspect';
import { Library } from '../src/main/library';
import { isRunnable } from '../src/main/open';
import { preflight, reconcileOperations, removeToTrash } from '../src/main/removal';

let base: string;
let root: string;
let bin: string;
let store: Store;
let library: Library;

const put = async (relative: string, content: string) => {
  const path = join(root, relative);
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, content);
  return path;
};

const trash = (path: string) => rename(path, join(bin, basename(path)));

const idOf = (name: string) => store.items().find((i) => i.name === name)!.id;

const statuses = async (run: ReturnType<typeof removeToTrash>) =>
  (await run).map((result) => result.status);

const decide = (name: string, decision: 'keep' | 'remove') =>
  store.commit(createBatch(store.session(), [[idOf(name), decision]]));

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'sorta-test-')));
  root = join(base, 'library');
  bin = join(base, 'bin');
  await mkdir(root);
  await mkdir(bin);
  store = new Store(':memory:');
  library = new Library(store);
});

afterEach(async () => {
  store.close();
  await rm(base, { recursive: true, force: true });
});

describe('scanning', () => {
  it('stays inside the folder and skips hidden entries and links', async () => {
    await put('a.txt', 'a');
    await put('sub/b.txt', 'b');
    await put('.secret', 'x');
    await put('.git/config', 'x');
    const outside = join(base, 'outside');
    await mkdir(outside);
    await writeFile(join(outside, 'private.txt'), 'p');
    await symlink(outside, join(root, 'link-dir'));
    await symlink(join(outside, 'private.txt'), join(root, 'link.txt'));

    const result = await library.addFolder(root);
    expect(result.status).toBe('added');
    expect(
      store
        .items()
        .map((i) => i.relativePath)
        .sort(),
    ).toEqual(['a.txt', 'sub', 'sub/b.txt']);
  });

  it('offers a subfolder only when everything in it is accounted for', async () => {
    await put('plain/a.txt', 'aa');
    await put('plain/deeper/b.txt', 'bbb');
    await put('project/.git/config', 'x');
    await put('project/main.ts', 'x');
    await put('deep-secret/more/.env', 'x');
    await mkdir(join(root, 'linked'));
    await symlink(base, join(root, 'linked', 'out'));
    await library.addFolder(root);
    const folders = library.snapshot().items.filter((i) => i.kind === 'folder');
    expect(folders).toMatchObject([{ name: 'plain', size: 5, ext: '' }]);
  });

  it('forgets a removed folder without touching its files', async () => {
    await put('a.txt', 'a');
    const added = await library.addFolder(root);
    decide('a.txt', 'remove');
    const snapshot = library.removeFolder((added as { folderId: string }).folderId);
    expect(snapshot).toMatchObject({ folders: [], items: [], session: { decisions: {} } });
    expect(existsSync(join(root, 'a.txt'))).toBe(true);
  });

  it('can be cancelled, leaving nothing half added', async () => {
    await put('a.txt', 'a');
    const cancelling: Library = new Library(store, () => cancelling.cancel());
    expect(await cancelling.addFolder(root)).toEqual({ status: 'cancelled' });
    expect(store.folders()).toHaveLength(0);
  });

  it('rejects overlapping and protected folders', async () => {
    await mkdir(join(root, 'sub'));
    await library.addFolder(root);
    expect(await library.addFolder(join(root, 'sub'))).toMatchObject({ status: 'rejected' });
    expect(await library.addFolder('/etc')).toMatchObject({ status: 'rejected' });
  });

  it('asks again about a file that changed, and keeps decisions for an unplugged folder', async () => {
    await put('a.txt', 'a');
    await put('b.txt', 'b');
    await library.addFolder(root);
    decide('a.txt', 'remove');
    decide('b.txt', 'keep');

    await writeFile(join(root, 'a.txt'), 'changed content');
    await library.rescan();
    expect(store.session().decisions).toEqual({ [idOf('b.txt')]: 'keep' });
    expect(store.session().history).toHaveLength(1);

    await rename(root, `${root}-away`);
    const snapshot = await library.rescan();
    expect(snapshot.folders[0]!.available).toBe(false);
    expect(snapshot.items).toHaveLength(0);
    expect(Object.keys(snapshot.session.decisions)).toHaveLength(1);
  });
});

describe('persistence', () => {
  it('matches the core reducer after commit and undo', async () => {
    await put('a.txt', 'a');
    await put('b.txt', 'b');
    await library.addFolder(root);
    let expected = emptySession();
    const first = createBatch(expected, [[idOf('a.txt'), 'keep']]);
    expected = applyBatch(expected, first);
    const second = {
      ...createBatch(expected, [
        [idOf('a.txt'), 'remove'],
        [idOf('b.txt'), 'keep'],
      ]),
      skippedGroupId: 'g',
    };
    expected = applyBatch(expected, second);
    store.commit(first);
    store.commit(second);
    expect(store.session()).toEqual(expected);
    store.undo();
    expect(store.session()).toEqual(undo(expected));
  });
});

describe('upgrading', () => {
  it('opens a database made by the first version without losing decisions', () => {
    const path = join(base, 'old.db');
    const old = new DatabaseSync(path);
    old.exec(`
      CREATE TABLE folders (id TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE);
      CREATE TABLE items (
        id TEXT PRIMARY KEY, folder_id TEXT NOT NULL, path TEXT NOT NULL UNIQUE,
        relative_path TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL,
        mtime_ns TEXT NOT NULL, modified_ms INTEGER NOT NULL, ino TEXT NOT NULL,
        dev TEXT NOT NULL, sha256 TEXT, fingerprint TEXT);
      CREATE TABLE decisions (item_id TEXT PRIMARY KEY, decision TEXT NOT NULL);
      INSERT INTO folders VALUES ('f', '/somewhere');
      INSERT INTO items VALUES
        ('i', 'f', '/somewhere/a', 'a', 'a', 1, '1', 1, '1', '1', NULL, NULL);
      INSERT INTO decisions VALUES ('i', 'keep');
    `);
    old.close();

    const upgraded = new Store(path);
    expect(upgraded.folders()).toEqual([{ id: 'f', path: '/somewhere', subfolders: true }]);
    expect(upgraded.item('i')).toMatchObject({ name: 'a', tree: null });
    expect(upgraded.session().decisions).toEqual({ i: 'keep' });
    upgraded.close();
    new Store(path).close();
  });
});

describe('removal', () => {
  beforeEach(async () => {
    await put('old.txt', 'old');
    await put('keep.txt', 'keep');
    await put('sub/nested.txt', 'nested');
    await library.addFolder(root);
  });

  it('trashes only files marked Remove', async () => {
    decide('old.txt', 'remove');
    decide('keep.txt', 'keep');
    const results = await removeToTrash(store, [idOf('old.txt'), idOf('keep.txt')], trash);
    expect(results).toMatchObject([{ name: 'old.txt', status: 'success' }]);
    expect(existsSync(join(root, 'old.txt'))).toBe(false);
    expect(existsSync(join(root, 'keep.txt'))).toBe(true);
    expect(store.session().history).toHaveLength(0);
  });

  it('leaves a file edited after review alone and drops its decision', async () => {
    decide('old.txt', 'remove');
    await writeFile(join(root, 'old.txt'), 'new and important');
    expect(await statuses(removeToTrash(store, [idOf('old.txt')], trash))).toEqual(['changed']);
    expect(existsSync(join(root, 'old.txt'))).toBe(true);
    expect(store.session().decisions).toEqual({});
  });

  it('refuses a directory that was swapped for a link', async () => {
    decide('nested.txt', 'remove');
    const outside = join(base, 'outside');
    await rename(join(root, 'sub'), outside);
    await symlink(outside, join(root, 'sub'));
    expect(await statuses(removeToTrash(store, [idOf('nested.txt')], trash))).toEqual(['failed']);
    expect(existsSync(join(outside, 'nested.txt'))).toBe(true);
  });

  it('never reports success that did not happen', async () => {
    decide('old.txt', 'remove');
    const refused = () => Promise.reject(new Error('denied'));
    const ignored = () => Promise.resolve();
    expect(await statuses(removeToTrash(store, [idOf('old.txt')], refused))).toEqual(['failed']);
    expect(await statuses(removeToTrash(store, [idOf('old.txt')], ignored))).toEqual(['failed']);
    expect(store.session().decisions[idOf('old.txt')]).toBe('remove');
  });

  it('settles interrupted operations without retrying', async () => {
    const id = idOf('old.txt');
    store.beginOperation(id, join(root, 'old.txt'));
    await reconcileOperations(store);
    expect(store.unfinishedOperations()).toHaveLength(0);
    expect(existsSync(join(root, 'old.txt'))).toBe(true);
  });
});

describe('removing a folder', () => {
  beforeEach(async () => {
    await put('project/a.txt', 'a');
    await put('project/deep/b.txt', 'b');
    await put('other.txt', 'o');
    await library.addFolder(root);
  });

  it('moves it whole and forgets its contents', async () => {
    decide('project', 'remove');
    decide('a.txt', 'remove');
    const results = await removeToTrash(store, [idOf('a.txt'), idOf('project')], trash);
    expect(results).toMatchObject([
      { name: 'project', status: 'success' },
      { name: 'a.txt', status: 'success', message: 'Moved to Trash with its folder' },
    ]);
    expect(existsSync(join(bin, 'project', 'deep', 'b.txt'))).toBe(true);
    expect(store.items().map((i) => i.name)).toEqual(['other.txt']);
  });

  it('refuses when a file inside was kept', async () => {
    decide('b.txt', 'keep');
    decide('project', 'remove');
    expect(await preflight(store, [idOf('project')])).toMatchObject([
      { reason: 'Contains files you chose to keep. Not moved.' },
    ]);
    expect(await statuses(removeToTrash(store, [idOf('project')], trash))).toEqual(['failed']);
    expect(existsSync(join(root, 'project'))).toBe(true);
  });

  it.each([
    ['a file was edited', () => put('project/deep/b.txt', 'rewritten')],
    ['a file appeared', () => put('project/deep/new.txt', 'n')],
    ['a hidden file appeared', () => put('project/.env', 'secret')],
    ['a file disappeared', () => rm(join(root, 'project/a.txt'))],
  ])('asks again after %s', async (_case, change) => {
    decide('project', 'remove');
    await change();
    expect(await statuses(removeToTrash(store, [idOf('project')], trash))).toEqual(['changed']);
    expect(existsSync(join(root, 'project'))).toBe(true);
    expect(store.session().decisions).toEqual({});
  });
});

/** A ZIP with a central directory only, which is all the inspector reads. */
function zipOf(names: string[]): Buffer {
  const records = names.map((name) => {
    const record = Buffer.alloc(46 + Buffer.byteLength(name));
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt32LE(3, 20);
    record.writeUInt32LE(9, 24);
    record.writeUInt16LE(Buffer.byteLength(name), 28);
    record.write(name, 46);
    return record;
  });
  const directory = Buffer.concat(records);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(names.length, 8);
  end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(directory.length, 12);
  return Buffer.concat([directory, end]);
}

describe('inspecting and opening', () => {
  it('lists a ZIP without extracting it, and says why it cannot', async () => {
    const zip = join(base, 'a.zip');
    await writeFile(zip, zipOf(['docs/', 'docs/read me.txt']));
    expect((await listZip(zip)).entries).toMatchObject([
      { path: 'docs/', directory: true },
      { path: 'docs/read me.txt', size: 9, compressed: 3, directory: false, encrypted: false },
    ]);
    const broken = join(base, 'broken.zip');
    await writeFile(broken, 'not a zip');
    expect(await listZip(broken)).toMatchObject({
      entries: [],
      note: expect.stringMatching(/not found/),
    });
  });

  it('lists a folder without hidden items or links', async () => {
    await put('a.txt', 'a');
    await put('.hidden', 'x');
    await symlink(base, join(root, 'out'));
    const listing = await listFolder(root);
    expect(listing.entries).toEqual([{ path: 'a.txt', size: 1, directory: false }]);
    expect(listing.note).toMatch(/not listed/);
  });

  it('treats programs and scripts as not openable', async () => {
    expect(await isRunnable(await put('a.desktop', '[Desktop Entry]'))).toBe(true);
    expect(await isRunnable(await put('tool', '#!/bin/sh'))).toBe(true);
    expect(await isRunnable(await put('photo.jpg', 'jpeg'))).toBe(false);
  });
});

describe('content', () => {
  it('groups by bytes, never by name, and reads text', async () => {
    await put('a/report.txt', 'same');
    await put('b/report.txt', 'diff');
    await put('copy.txt', 'same');
    await library.addFolder(root);
    const sets = await exactDuplicates(
      store,
      store.items().map((i) => i.id),
    );
    expect(sets).toHaveLength(1);
    expect(sets[0]!.map((id) => store.item(id)!.relativePath).sort()).toEqual([
      'a/report.txt',
      'copy.txt',
    ]);
    expect(await readText(store, idOf('copy.txt'))).toBe('same');
  });
});
