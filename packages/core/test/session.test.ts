import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  createBatch,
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
    expect(itemsInScope(items, { folderId: null, kind: 'Other' }).map((i) => i.id)).toEqual(['c']);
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
    const skipped = { ...decided, skippedGroupIds: ['g2'] };
    expect(currentGroup(groups, skipped, scoped)).toMatchObject({ index: 2, total: 2 });
  });
});
