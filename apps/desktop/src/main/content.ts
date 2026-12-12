import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { checkIdentity, extensionOf, kindOfExtension } from '@sorta/core';
import mammoth from 'mammoth';
import type { ItemRecord, Store } from './db';
import { identityOf, isContained, statIfPresent } from './fs';

const TEXT_LIMIT = 64 * 1024;
const DOCX_LIMIT = 20 * 1024 * 1024;

/** The item, if its file is still the one that was scanned and still inside its folder. */
export async function readableItem(store: Store, id: string): Promise<ItemRecord | null> {
  const item = store.item(id);
  const folder = item && store.folders().find((f) => f.id === item.folderId);
  if (!item || !folder || !(await isContained(folder.path, item.path))) return null;
  const stats = await statIfPresent(item.path);
  if (!stats?.isFile() || checkIdentity(item, identityOf(stats)) !== 'ok') return null;
  return item;
}

function sha256(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')));
  });
}

/** Sets of byte-identical files. Only files sharing a size are read. */
export async function exactDuplicates(store: Store, ids: readonly string[]): Promise<string[][]> {
  const bySize = new Map<number, string[]>();
  for (const id of ids) {
    const item = store.item(id);
    if (!item || item.tree !== null || item.size === 0) continue;
    bySize.set(item.size, [...(bySize.get(item.size) ?? []), id]);
  }
  const byHash = new Map<string, string[]>();
  for (const candidates of bySize.values()) {
    if (candidates.length < 2) continue;
    for (const id of candidates) {
      const item = await readableItem(store, id);
      if (!item) continue;
      let hash = item.sha256;
      if (!hash) {
        hash = await sha256(item.path).catch(() => null);
        if (!hash) continue;
        store.setHash(id, hash);
      }
      byHash.set(hash, [...(byHash.get(hash) ?? []), id]);
    }
  }
  return [...byHash.values()].filter((set) => set.length > 1);
}

/** Start of a text or DOCX file; empty when there is nothing to show. */
export async function readText(store: Store, id: string): Promise<string> {
  const item = await readableItem(store, id);
  if (!item) return '';
  const ext = extensionOf(item.name);
  try {
    if (ext === 'docx') {
      if (item.size > DOCX_LIMIT) return '';
      const { value } = await mammoth.extractRawText({ path: item.path });
      return value.slice(0, TEXT_LIMIT);
    }
    if (kindOfExtension(ext) !== 'text') return '';
    const file = await open(item.path, 'r');
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(TEXT_LIMIT), 0, TEXT_LIMIT, 0);
      return buffer.subarray(0, bytesRead).toString('utf8');
    } finally {
      await file.close();
    }
  } catch {
    return '';
  }
}
