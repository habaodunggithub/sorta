import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { applyBatch, createBatch, emptySession, undo } from '@sorta/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exactDuplicates, readText } from '../src/main/content';
import { Store } from '../src/main/db';
import { Library } from '../src/main/library';
import { reconcileOperations, removeToTrash } from '../src/main/removal';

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
    ).toEqual(['a.txt', 'sub/b.txt']);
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
    const counts = await removeToTrash(store, [idOf('old.txt'), idOf('keep.txt')], trash);
    expect(counts).toEqual({ trashed: 1, failed: 0, changed: 0 });
    expect(existsSync(join(root, 'old.txt'))).toBe(false);
    expect(existsSync(join(root, 'keep.txt'))).toBe(true);
    expect(store.session().history).toHaveLength(0);
  });

  it('leaves a file edited after review alone and drops its decision', async () => {
    decide('old.txt', 'remove');
    await writeFile(join(root, 'old.txt'), 'new and important');
    const counts = await removeToTrash(store, [idOf('old.txt')], trash);
    expect(counts).toMatchObject({ trashed: 0, changed: 1 });
    expect(existsSync(join(root, 'old.txt'))).toBe(true);
    expect(store.session().decisions).toEqual({});
  });

  it('refuses a directory that was swapped for a link', async () => {
    decide('nested.txt', 'remove');
    const outside = join(base, 'outside');
    await rename(join(root, 'sub'), outside);
    await symlink(outside, join(root, 'sub'));
    const counts = await removeToTrash(store, [idOf('nested.txt')], trash);
    expect(counts).toMatchObject({ trashed: 0, failed: 1 });
    expect(existsSync(join(outside, 'nested.txt'))).toBe(true);
  });

  it('never reports success that did not happen', async () => {
    decide('old.txt', 'remove');
    const refused = await removeToTrash(store, [idOf('old.txt')], () =>
      Promise.reject(new Error('denied')),
    );
    const ignored = await removeToTrash(store, [idOf('old.txt')], () => Promise.resolve());
    expect(refused).toMatchObject({ trashed: 0, failed: 1 });
    expect(ignored).toMatchObject({ trashed: 0, failed: 1 });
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
