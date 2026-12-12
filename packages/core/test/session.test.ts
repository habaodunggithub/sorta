import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  coveredIds,
  createBatch,
  holdsKeptFile,
  currentGroup,
  emptySession,
  itemsInScope,
  nextUndecided,
  sessionStats,
  undo,
  type DataItem,
  type SimilarityGroup,
} from '../src';

const item = (id: string, extra: Partial<DataItem> = {}): DataItem => ({
  id,
  folderId: 'f1',
  name: `${id}.jpg`,
  ext: 'jpg',
  kind: 'image',
  size: 100,
  modifiedMs: 0,
  relativePath: `${id}.jpg`,
  ...extra,
});

describe('decisions and undo', () => {
  it('records a decision and reverts it', () => {
    const start = emptySession();
    const next = applyBatch(start, createBatch(start, [['a', 'remove']]));
    expect(next.decisions).toEqual({ a: 'remove' });
    expect(undo(next)).toEqual(start);
  });

  it('reverts a whole group decision in one step, restoring previous values', () => {
    let state = emptySession();
    state = applyBatch(state, createBatch(state, [['a', 'skip']]));
    const before = state;
    state = applyBatch(
      state,
      createBatch(state, [
        ['a', 'keep'],
        ['b', 'remove'],
      ]),
    );
    expect(undo(state)).toEqual(before);
  });

  it('reverts a skipped group', () => {
    const state = applyBatch(emptySession(), { changes: [], skippedGroupId: 'g1' });
    expect(state.skippedGroupIds).toEqual(['g1']);
    expect(undo(state).skippedGroupIds).toEqual([]);
  });

  it('does nothing when there is nothing to undo', () => {
    const state = emptySession();
    expect(undo(state)).toBe(state);
  });
});

describe('queries', () => {
  const items = [
    item('a'),
    item('b', { kind: 'pdf', folderId: 'f2', size: 500 }),
    item('c', { kind: 'archive' }),
  ];

  it('filters by folder and kind', () => {
    expect(itemsInScope(items, { folderId: null, kind: 'All files' })).toHaveLength(3);
    expect(itemsInScope(items, { folderId: 'f2', kind: 'PDF' }).map((i) => i.id)).toEqual(['b']);
    expect(itemsInScope(items, { folderId: null, kind: 'Archives' }).map((i) => i.id)).toEqual([
      'c',
    ]);
  });

  it('applies sort order, size, date and subfolder filters', () => {
    const list = [
      item('old', { modifiedMs: 1, size: 900 }),
      item('new', { modifiedMs: 5, size: 100 }),
      item('deep', { modifiedMs: 3, size: 500, relativePath: 'sub/deep.jpg' }),
    ];
    const ids = (extra: Partial<Parameters<typeof itemsInScope>[1]>) =>
      itemsInScope(list, { folderId: null, kind: 'All files', ...extra }).map((i) => i.id);
    expect(ids({})).toEqual(['new', 'deep', 'old']);
    expect(ids({ sort: 'oldest' })).toEqual(['old', 'deep', 'new']);
    expect(ids({ sort: 'largest' })).toEqual(['old', 'deep', 'new']);
    expect(ids({ sort: 'name' })).toEqual(['deep', 'new', 'old']);
    expect(ids({ minBytes: 500 })).toEqual(['deep', 'old']);
    expect(ids({ modifiedFromMs: 3 })).toEqual(['new', 'deep']);
    expect(ids({ shallowFolderIds: new Set(['f1']) })).toEqual(['new', 'old']);
  });

  it('knows what a removed folder takes with it', () => {
    const folder = item('dir', { kind: 'folder', size: 300, relativePath: 'dir' });
    const inside = item('x', { relativePath: 'dir/x.jpg' });
    const beside = item('y', { relativePath: 'directory/y.jpg' });
    const elsewhere = item('z', { folderId: 'f2', relativePath: 'dir/z.jpg' });
    const all = [folder, inside, beside, elsewhere];
    expect(coveredIds(all, { dir: 'keep' })).toEqual(new Set());
    expect(coveredIds(all, { dir: 'remove' })).toEqual(new Set(['x']));
    expect(holdsKeptFile(folder, all, { x: 'keep' })).toBe(true);
    expect(holdsKeptFile(folder, all, { y: 'keep', z: 'keep', x: 'remove' })).toBe(false);
    // Bytes inside the folder are not counted twice.
    expect(sessionStats(all, { dir: 'remove', x: 'remove' })).toMatchObject({
      remove: 2,
      removeBytes: 300,
    });
  });

  it('counts decisions and pending bytes', () => {
    expect(sessionStats(items, { a: 'keep', b: 'remove', c: 'skip' })).toEqual({
      keep: 1,
      remove: 1,
      skip: 1,
      removeBytes: 500,
    });
    expect(nextUndecided(items, { a: 'keep' })?.id).toBe('b');
  });

  it('moves past groups that are skipped or have fewer than two undecided files', () => {
    const groups: SimilarityGroup[] = [
      { id: 'g1', type: 'near', memberIds: ['a', 'b'], suggestedKeepId: 'a' },
      { id: 'g2', type: 'near', memberIds: ['c', 'd'], suggestedKeepId: 'c' },
    ];
    const scoped = new Set(['a', 'b', 'c', 'd']);
    const decided = { ...emptySession(), decisions: { a: 'keep' as const } };
    expect(currentGroup(groups, decided, scoped).group?.id).toBe('g2');
    // A group picked by hand is shown, even if it was skipped, while it is still open.
    expect(currentGroup(groups, { ...decided, skippedGroupIds: ['g2'] }, scoped, 'g2').index).toBe(
      1,
    );
    expect(currentGroup(groups, decided, scoped, 'g1').group?.id).toBe('g2');
    const skipped = { ...decided, skippedGroupIds: ['g2'] };
    expect(currentGroup(groups, skipped, scoped)).toMatchObject({ index: 2, total: 2 });
  });
});
