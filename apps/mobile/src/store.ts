import {
  applyBatch,
  emptySession,
  forgetItems,
  undo as undoSession,
  type Batch,
  type Decision,
  type FileIdentity,
  type ImageFingerprint,
  type SessionState,
} from '@sorta/core';
import type { Database, Write } from './db';
import type { ScanSource, ScannedFile } from './device';

export interface SourceRecord extends ScanSource {
  name: string;
  subfolders: boolean;
  /** Order in which sources were added. */
  order: number;
}

export interface ItemRecord extends ScannedFile {
  sourceId: string;
}

export interface Cached {
  sha256?: string;
  fingerprint?: ImageFingerprint;
}

const sameFile = (a: FileIdentity, b: FileIdentity) =>
  a.size === b.size && a.mtimeNs === b.mtimeNs && a.ino === b.ino;

const historyKey = (seq: number) => String(seq).padStart(12, '0');

/**
 * What the app remembers: the added sources, the files last seen in them, the
 * decisions with their undo log, and a journal of moves to the Trash. Held in
 * memory and written through, one transaction per change.
 */
export class Store {
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly db: Database,
    private readonly sourceMap: Map<string, SourceRecord>,
    private readonly itemMap: Map<string, ItemRecord>,
    private readonly cache: Map<string, Cached>,
    private readonly operations: Set<string>,
    private state: SessionState,
    /** Keys of the undo log, oldest first, in step with `state.history`. */
    private historyKeys: string[],
  ) {}

  static async open(db: Database): Promise<Store> {
    const [sources, items, decisions, skipped, unpacked, history, operations, cache] =
      await Promise.all([
        db.readAll<SourceRecord>('sources'),
        db.readAll<ItemRecord>('items'),
        db.readAll<Decision>('decisions'),
        db.readAll<true>('skipped'),
        db.readAll<number>('unpacked'),
        db.readAll<Batch>('history'),
        db.readAll<true>('operations'),
        db.readAll<Cached>('cache'),
      ]);
    return new Store(
      db,
      new Map(sources),
      new Map(items),
      new Map(cache),
      new Set(operations.map(([id]) => id)),
      {
        ...emptySession(),
        decisions: Object.fromEntries(decisions),
        skippedGroupIds: skipped.map(([id]) => id),
        // In the order they were unpacked.
        unpackedIds: unpacked.sort(([, a], [, b]) => a - b).map(([id]) => id),
        history: history.map(([, batch]) => batch),
      },
      history.map(([key]) => key),
    );
  }

  /** Writes are applied in the order they were made. */
  private save(writes: Write[]): Promise<void> {
    const result = this.queue.then(() => this.db.write(writes));
    this.queue = result.catch(() => {});
    return result;
  }

  sources(): SourceRecord[] {
    return [...this.sourceMap.values()].sort((a, b) => a.order - b.order);
  }

  async addSource(source: Omit<SourceRecord, 'order' | 'subfolders'>): Promise<SourceRecord> {
    const order = Math.max(0, ...this.sources().map((s) => s.order)) + 1;
    const record = { ...source, order, subfolders: true };
    this.sourceMap.set(record.id, record);
    await this.save([{ table: 'sources', key: record.id, value: record }]);
    return record;
  }

  setSubfolders(id: string, on: boolean): Promise<void> {
    const source = this.sourceMap.get(id);
    if (!source) return Promise.resolve();
    const next = { ...source, subfolders: on };
    this.sourceMap.set(id, next);
    return this.save([{ table: 'sources', key: id, value: next }]);
  }

  /** Forgets a source and every decision about its contents. Touches no file. */
  removeSource(id: string): Promise<void> {
    this.sourceMap.delete(id);
    const ids = this.items(id).map((item) => item.id);
    return this.save([{ table: 'sources', key: id }, ...this.dropItems(ids)]);
  }

  items(sourceId?: string): ItemRecord[] {
    const all = [...this.itemMap.values()];
    return sourceId ? all.filter((item) => item.sourceId === sourceId) : all;
  }

  item(id: string): ItemRecord | undefined {
    return this.itemMap.get(id);
  }

  /** Brings a source's files in line with a fresh scan. Changed files lose their decision. */
  syncSource(sourceId: string, files: readonly ScannedFile[]): Promise<void> {
    const known = new Map(this.items(sourceId).map((item) => [item.id, item]));
    const writes: Write[] = [];
    const changed: string[] = [];
    for (const file of files) {
      const old = known.get(file.id);
      known.delete(file.id);
      const next: ItemRecord = { ...file, sourceId };
      if (old && !sameFile(old, next)) {
        changed.push(file.id);
        this.cache.delete(file.id);
        writes.push({ table: 'cache', key: file.id });
      }
      if (old && JSON.stringify(old) === JSON.stringify(next)) continue;
      this.itemMap.set(next.id, next);
      writes.push({ table: 'items', key: next.id, value: next });
    }
    writes.push(...this.forget(changed), ...this.dropItems([...known.keys()]));
    return this.save(writes);
  }

  private dropItems(ids: readonly string[]): Write[] {
    const writes = this.forget(ids);
    for (const id of ids) {
      this.itemMap.delete(id);
      this.cache.delete(id);
      writes.push({ table: 'items', key: id }, { table: 'cache', key: id });
    }
    return writes;
  }

  /** Drops decisions and undo entries that mention these items. */
  private forget(ids: readonly string[]): Write[] {
    if (ids.length === 0) return [];
    const dropped = new Set(ids);
    const writes: Write[] = ids
      .filter((id) => this.state.decisions[id])
      .map((id) => ({ table: 'decisions', key: id }));
    const history: Batch[] = [];
    const keys: string[] = [];
    this.state.history.forEach((batch, i) => {
      // One batch at a time, so each result can be matched to its key.
      const [kept] = forgetItems({ ...emptySession(), history: [batch] }, dropped).history;
      const key = this.historyKeys[i]!;
      if (kept !== batch) writes.push({ table: 'history', key, value: kept });
      if (kept) {
        history.push(kept);
        keys.push(key);
      }
    });
    this.state = { ...forgetItems(this.state, dropped), history };
    this.historyKeys = keys;
    return writes;
  }

  discardDecision(id: string): Promise<void> {
    return this.save(this.forget([id]));
  }

  deleteItems(ids: readonly string[]): Promise<void> {
    return this.save(this.dropItems(ids));
  }

  updateIdentity(id: string, identity: FileIdentity): Promise<void> {
    const item = this.itemMap.get(id);
    if (!item) return Promise.resolve();
    const next = { ...item, ...identity };
    this.itemMap.set(id, next);
    this.cache.delete(id);
    return this.save([
      { table: 'items', key: id, value: next },
      { table: 'cache', key: id },
    ]);
  }

  session(): SessionState {
    return this.state;
  }

  commit(batch: Batch): Promise<void> {
    this.state = applyBatch(this.state, batch);
    const key = historyKey(Number(this.historyKeys.at(-1) ?? 0) + 1);
    this.historyKeys = [...this.historyKeys, key];
    const writes: Write[] = batch.changes.map((change) => ({
      table: 'decisions',
      key: change.itemId,
      value: change.next ?? undefined,
    }));
    if (batch.skippedGroupId) {
      writes.push({ table: 'skipped', key: batch.skippedGroupId, value: true });
    }
    if (batch.unpackedId) {
      writes.push({ table: 'unpacked', key: batch.unpackedId, value: Date.now() });
    }
    writes.push({ table: 'history', key, value: batch });
    return this.save(writes);
  }

  undo(): Promise<void> {
    const batch = this.state.history.at(-1);
    if (!batch) return Promise.resolve();
    this.state = undoSession(this.state);
    const key = this.historyKeys.at(-1)!;
    this.historyKeys = this.historyKeys.slice(0, -1);
    const writes: Write[] = batch.changes.map((change) => ({
      table: 'decisions',
      key: change.itemId,
      value: change.previous ?? undefined,
    }));
    if (batch.skippedGroupId) writes.push({ table: 'skipped', key: batch.skippedGroupId });
    if (batch.unpackedId) writes.push({ table: 'unpacked', key: batch.unpackedId });
    writes.push({ table: 'history', key });
    return this.save(writes);
  }

  clearHistory(): Promise<void> {
    const writes: Write[] = this.historyKeys.map((key) => ({ table: 'history', key }));
    this.historyKeys = [];
    this.state = { ...this.state, history: [] };
    return this.save(writes);
  }

  /** Starts over on the same sources. */
  resetSession(): Promise<void> {
    const writes: Write[] = [
      ...Object.keys(this.state.decisions).map((key): Write => ({ table: 'decisions', key })),
      ...this.state.skippedGroupIds.map((key): Write => ({ table: 'skipped', key })),
      ...this.state.unpackedIds.map((key): Write => ({ table: 'unpacked', key })),
      ...this.historyKeys.map((key): Write => ({ table: 'history', key })),
    ];
    this.state = emptySession();
    this.historyKeys = [];
    return this.save(writes);
  }

  cached(id: string): Cached {
    return this.cache.get(id) ?? {};
  }

  setCached(id: string, part: Cached): Promise<void> {
    const next = { ...this.cache.get(id), ...part };
    this.cache.set(id, next);
    return this.save([{ table: 'cache', key: id, value: next }]);
  }

  clearCache(): Promise<void> {
    const writes: Write[] = [...this.cache.keys()].map((key) => ({ table: 'cache', key }));
    this.cache.clear();
    return this.save(writes);
  }

  /** The journal: written before a move starts, removed once its outcome is known. */
  beginOperations(ids: readonly string[]): Promise<void> {
    ids.forEach((id) => this.operations.add(id));
    return this.save(ids.map((key) => ({ table: 'operations', key, value: true })));
  }

  finishOperations(ids: readonly string[]): Promise<void> {
    ids.forEach((id) => this.operations.delete(id));
    return this.save(ids.map((key) => ({ table: 'operations', key })));
  }

  unfinishedOperations(): string[] {
    return [...this.operations];
  }
}
