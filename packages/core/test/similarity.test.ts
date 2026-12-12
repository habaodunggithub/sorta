import { describe, expect, it } from 'vitest';
import {
  buildGroups,
  clusterNearDuplicates,
  COLOR_SAMPLE_SIZE,
  HASH_INPUT_SIZE,
  hammingDistance,
  isNearDuplicate,
  perceptualHash,
  type DataItem,
  type ImageFingerprint,
} from '../src';

const SIZE = HASH_INPUT_SIZE;

function picture(shade: (x: number, y: number) => number, width = 400): ImageFingerprint {
  const gray = Array.from({ length: SIZE * SIZE }, (_, i) =>
    Math.max(0, Math.min(255, shade(i % SIZE, Math.floor(i / SIZE)))),
  );
  const color = Array.from({ length: COLOR_SAMPLE_SIZE ** 2 * 3 }, () => gray[0]!);
  return { width, height: 300, hash: perceptualHash(gray), gray, color };
}

const hills = (x: number, y: number) => 120 + 80 * Math.sin(x / 4) * Math.cos(y / 6);
const stripes = (x: number) => (x % 8 < 4 ? 30 : 220);

describe('perceptual hash', () => {
  it('counts differing bits across both words', () => {
    expect(hammingDistance([0, 0], [0b101, 0x80000000])).toBe(3);
    expect(hammingDistance([0xffffffff, 0xffffffff], [0, 0])).toBe(64);
  });

  it('treats a slightly brighter copy as the same picture', () => {
    expect(
      isNearDuplicate(
        picture(hills),
        picture((x, y) => hills(x, y) + 4),
      ),
    ).toBe(true);
  });

  it('separates different pictures and different aspect ratios', () => {
    expect(isNearDuplicate(picture(hills), picture(stripes))).toBe(false);
    expect(isNearDuplicate(picture(hills), picture(hills, 600))).toBe(false);
  });
});

describe('grouping', () => {
  it('does not chain A~B~C when A and C differ', () => {
    const base = picture(hills);
    const shifted = (offset: number): ImageFingerprint => ({
      ...base,
      gray: base.gray.map((v) => v + offset),
    });
    const clusters = clusterNearDuplicates([
      { id: 'a', fingerprint: shifted(0) },
      { id: 'b', fingerprint: shifted(8) },
      { id: 'c', fingerprint: shifted(16) },
    ]);
    expect(clusters).toEqual([['a', 'b']]);
  });

  it('prefers exact groups and suggests the highest resolution', () => {
    const items = ['a', 'b', 'c', 'd'].map((id): DataItem => ({
      id,
      folderId: 'f',
      name: id,
      ext: 'jpg',
      kind: 'image',
      size: 10,
      modifiedMs: 0,
      relativePath: id,
    }));
    const prints = new Map([
      ['a', picture(hills)],
      ['b', picture(hills)],
      ['c', picture(stripes, 400)],
      ['d', picture(stripes, 410)],
    ]);
    const groups = buildGroups(items, [['a', 'b']], prints);
    expect(groups.map((g) => [g.type, g.memberIds])).toEqual([
      ['exact', ['a', 'b']],
      ['near', ['c', 'd']],
    ]);
    expect(groups[1]!.suggestedKeepId).toBe('d');
  });
});
