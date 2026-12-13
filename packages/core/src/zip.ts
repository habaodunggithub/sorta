/*
 * Reads a ZIP's central directory only: nothing is decompressed, and the archive
 * is never loaded whole. The platform supplies the bytes.
 */

declare const TextDecoder: new () => { decode(input: Uint8Array): string };

/** The most entries any folder or ZIP listing holds. */
export const MAX_LISTED_ENTRIES = 50_000;
const MAX_DIRECTORY_BYTES = 32 * 1024 * 1024;
/** The end record plus the longest possible comment. */
const TAIL_BYTES = 65_557;

const END_SIGNATURE = 0x06054b50;
const ENTRY_SIGNATURE = 0x02014b50;

export interface ZipEntry {
  /** "/" separated; a directory ends with "/". */
  path: string;
  size: number;
  compressed: number;
  encrypted: boolean;
  directory: boolean;
}

/** Exactly `length` bytes from `position`; rejects or returns fewer if it cannot. */
export type ReadBytes = (position: number, length: number) => Promise<Uint8Array>;

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Throws with a message fit to show the user. */
export async function readZipDirectory(source: ReadBytes, size: number): Promise<ZipEntry[]> {
  const read: ReadBytes = async (position, length) => {
    const bytes = await source(position, length);
    if (bytes.length !== length) throw new Error('ZIP file is truncated.');
    return bytes;
  };

  const tailSize = Math.min(size, TAIL_BYTES);
  const tailOffset = size - tailSize;
  const tail = view(await read(tailOffset, tailSize));
  let end = -1;
  for (let i = tailSize - 22; i >= 0 && end < 0; i--) {
    if (tail.getUint32(i, true) !== END_SIGNATURE) continue;
    if (i + 22 + tail.getUint16(i + 20, true) === tailSize) end = i;
  }
  if (end < 0) throw new Error('ZIP directory not found. File may be damaged or unsupported.');

  const count = tail.getUint16(end + 10, true);
  const length = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  if (tail.getUint16(end + 4, true) || tail.getUint16(end + 6, true)) {
    throw new Error('Multi-volume ZIP archives are not supported.');
  }
  if (count === 0xffff || length === 0xffffffff || offset === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported yet.');
  }
  if (
    count > MAX_LISTED_ENTRIES ||
    length > MAX_DIRECTORY_BYTES ||
    offset + length > tailOffset + end
  ) {
    throw new Error('ZIP directory is too large or invalid.');
  }

  const bytes = await read(offset, length);
  const directory = view(bytes);
  const names = new TextDecoder();
  const entries: ZipEntry[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > length || directory.getUint32(at, true) !== ENTRY_SIGNATURE) {
      throw new Error('Invalid ZIP directory entry.');
    }
    const nameLength = directory.getUint16(at + 28, true);
    const next =
      at +
      46 +
      nameLength +
      directory.getUint16(at + 30, true) +
      directory.getUint16(at + 32, true);
    if (next > length) throw new Error('Truncated ZIP entry.');
    const path = names.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    entries.push({
      path,
      size: directory.getUint32(at + 24, true),
      compressed: directory.getUint32(at + 20, true),
      encrypted: (directory.getUint16(at + 8, true) & 1) === 1,
      directory: path.endsWith('/'),
    });
    at = next;
  }
  return entries;
}
