import type { DataItem, SimilarityGroup } from './types';

/** Side of the grayscale square the perceptual hash is computed from. */
export const HASH_INPUT_SIZE = 32;
/** Side of the colour thumbnail used to verify a candidate pair. */
export const COLOR_SAMPLE_SIZE = 8;

const HASH_BITS = 8;
/** Conservative starting values: a wrong match is worse than a missed one. */
const MAX_HASH_DISTANCE = 8;
const MAX_RATIO_DIFFERENCE = 0.05;
const MAX_GRAY_DIFFERENCE = 10;
const MAX_COLOR_DIFFERENCE = 14;

export interface ImageFingerprint {
  width: number;
  height: number;
  /** 64-bit pHash as two unsigned 32-bit words. */
  hash: [number, number];
  /** HASH_INPUT_SIZE² grayscale values. */
  gray: number[];
  /** COLOR_SAMPLE_SIZE² RGB triples. */
  color: number[];
}

const COSINES = Array.from({ length: HASH_BITS }, (_, u) =>
  Array.from({ length: HASH_INPUT_SIZE }, (_, x) =>
    Math.cos(((2 * x + 1) * u * Math.PI) / (2 * HASH_INPUT_SIZE)),
  ),
);

/** DCT based perceptual hash of a HASH_INPUT_SIZE² grayscale image. */
export function perceptualHash(gray: ArrayLike<number>): [number, number] {
  const size = HASH_INPUT_SIZE;
  const coefficients: number[] = [];
  for (let v = 0; v < HASH_BITS; v++) {
    for (let u = 0; u < HASH_BITS; u++) {
      let sum = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          sum += gray[y * size + x]! * COSINES[u]![x]! * COSINES[v]![y]!;
        }
      }
      coefficients.push(sum);
    }
  }
  // The first coefficient is the average brightness and would skew the median.
  const sorted = coefficients.slice(1).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const words: [number, number] = [0, 0];
  coefficients.forEach((value, bit) => {
    if (value > median) words[bit >> 5]! |= 1 << (bit & 31);
  });
  return [words[0] >>> 0, words[1] >>> 0];
}

function popcount(value: number): number {
  let v = value - ((value >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export function hammingDistance(a: [number, number], b: [number, number]): number {
  return popcount((a[0] ^ b[0]) >>> 0) + popcount((a[1] ^ b[1]) >>> 0);
}

function meanDifference(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!);
  return sum / a.length;
}

export function isNearDuplicate(a: ImageFingerprint, b: ImageFingerprint): boolean {
  if (hammingDistance(a.hash, b.hash) > MAX_HASH_DISTANCE) return false;
  const ratioA = a.width / a.height;
  const ratioB = b.width / b.height;
  if (Math.abs(ratioA - ratioB) / ratioA > MAX_RATIO_DIFFERENCE) return false;
  return (
    meanDifference(a.gray, b.gray) <= MAX_GRAY_DIFFERENCE &&
    meanDifference(a.color, b.color) <= MAX_COLOR_DIFFERENCE
  );
}

/**
 * Complete-link clustering: a member must match every other member, so a chain
 * A~B~C never pulls two different images into one group.
 */
export function clusterNearDuplicates(
  entries: ReadonlyArray<{ id: string; fingerprint: ImageFingerprint }>,
): string[][] {
  const clusters: { id: string; fingerprint: ImageFingerprint }[][] = [];
  for (const entry of entries) {
    const home = clusters.find((cluster) =>
      cluster.every((member) => isNearDuplicate(member.fingerprint, entry.fingerprint)),
    );
    if (home) home.push(entry);
    else clusters.push([entry]);
  }
  return clusters.filter((c) => c.length > 1).map((c) => c.map((member) => member.id));
}

/** Highest resolution first, then largest file. Only a suggestion for what to keep. */
export function suggestKeep(
  memberIds: readonly string[],
  items: ReadonlyMap<string, DataItem>,
  fingerprints: ReadonlyMap<string, ImageFingerprint> = new Map(),
): string {
  const pixels = (id: string) => {
    const print = fingerprints.get(id);
    return print ? print.width * print.height : 0;
  };
  return [...memberIds].sort(
    (a, b) => pixels(b) - pixels(a) || (items.get(b)?.size ?? 0) - (items.get(a)?.size ?? 0),
  )[0]!;
}

function groupId(type: SimilarityGroup['type'], memberIds: readonly string[]): string {
  return `${type}:${[...memberIds].sort().join('|')}`;
}

/**
 * Builds the groups shown in Similar mode. Byte-identical files win: a file that
 * already sits in an exact group is not listed again in a near group.
 */
export function buildGroups(
  items: readonly DataItem[],
  exactSets: readonly string[][],
  fingerprints: ReadonlyMap<string, ImageFingerprint>,
): SimilarityGroup[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const groups: SimilarityGroup[] = [];
  const grouped = new Set<string>();
  const add = (type: SimilarityGroup['type'], ids: string[]) => {
    groups.push({
      id: groupId(type, ids),
      type,
      memberIds: ids,
      suggestedKeepId: suggestKeep(ids, byId, fingerprints),
    });
    ids.forEach((id) => grouped.add(id));
  };

  for (const set of exactSets) {
    const ids = set.filter((id) => byId.has(id));
    if (ids.length > 1) add('exact', ids);
  }
  const candidates = items.flatMap((item) => {
    const fingerprint = fingerprints.get(item.id);
    return fingerprint && !grouped.has(item.id) ? [{ id: item.id, fingerprint }] : [];
  });
  for (const ids of clusterNearDuplicates(candidates)) add('near', ids);
  return groups;
}
