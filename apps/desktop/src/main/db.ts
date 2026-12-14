import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { Batch, Decision, FileIdentity, ImageFingerprint, SessionState } from '@sorta/core';

export interface ScannedFile extends FileIdentity {
  path: string;
  relativePath: string;
  name: string;
  modifiedMs: number;
  /** Digest of everything visible below a subfolder; null for a file. */
  tree: string | null;
  /** A subfolder that holds something left out; it is never moved whole. */
  partial: boolean;
}

export interface ItemRecord extends ScannedFile {
  id: string;
  folderId: string;
  sha256: string | null;
}

/** What to do with files kept only in the cloud; null until the user is asked. */
export type CloudFiles = 'download' | 'leave' | null;

export interface FolderRecord {
  id: string;
  path: string;
  subfolders: boolean;
  cloudFiles: CloudFiles;
}

export type OperationStatus = 'in_progress' | 'applied' | 'failed' | 'unknown';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL UNIQUE,
    subfolders INTEGER NOT NULL DEFAULT 1,
    cloud_files TEXT
  );
  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    path TEXT NOT NULL UNIQUE,
    relative_path TEXT NOT NULL,
    name TEXT NOT NULL,
    size INTEGER NOT NULL,
    mtime_ns TEXT NOT NULL,
    modified_ms INTEGER NOT NULL,
    ino TEXT NOT NULL,
    dev TEXT NOT NULL,
    sha256 TEXT,
    fingerprint TEXT,
    tree TEXT,
    partial INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS items_folder ON items(folder_id);
  CREATE TABLE IF NOT EXISTS decisions (item_id TEXT PRIMARY KEY, decision TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS skipped_groups (id TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS unpacked_folders (id TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY AUTOINCREMENT, batch TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS operations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id TEXT NOT NULL,
    path TEXT NOT NULL,
    status TEXT NOT NULL,
    error TEXT,
    updated_at INTEGER NOT NULL
  );
  PRAGMA user_version = 2;
`;

/** Columns added after the first version of the database. */
const ADDED_COLUMNS = [
  ['folders', 'subfolders', 'INTEGER NOT NULL DEFAULT 1'],
  ['folders', 'cloud_files', 'TEXT'],
  ['items', 'tree', 'TEXT'],
  ['items', 'partial', 'INTEGER NOT NULL DEFAULT 0'],
] as const;

type Row = Record<string, string | number | null>;

const toRecord = (row: Row): ItemRecord => ({
  id: row.id as string,
  folderId: row.folder_id as string,
  path: row.path as string,
  relativePath: row.relative_path as string,
  name: row.name as string,
  size: row.size as number,
  mtimeNs: row.mtime_ns as string,
  modifiedMs: row.modified_ms as number,
  ino: row.ino as string,
  dev: row.dev as string,
  sha256: row.sha256 as string | null,
  tree: row.tree as string | null,
  partial: row.partial === 1,
});

export class Store {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
    for (const [table, column, type] of ADDED_COLUMNS) {
      const columns = this.all(`PRAGMA table_info(${table})`);
      if (columns.some((c) => c.name === column)) continue;
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  }

  close(): void {
    this.db.close();
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private all(sql: string, ...params: string[]): Row[] {
    return this.db.prepare(sql).all(...params) as Row[];
  }

  folders(): FolderRecord[] {
    const sql = 'SELECT id, path, subfolders, cloud_files FROM folders ORDER BY rowid';
    return this.all(sql).map((row) => ({
      id: row.id as string,
      path: row.path as string,
      subfolders: row.subfolders === 1,
      cloudFiles:
        row.cloud_files === 'download' || row.cloud_files === 'leave' ? row.cloud_files : null,
    }));
  }

  addFolder(path: string): FolderRecord {
    const folder: FolderRecord = { id: randomUUID(), path, subfolders: true, cloudFiles: null };
    this.db.prepare('INSERT INTO folders (id, path) VALUES (?, ?)').run(folder.id, path);
    return folder;
  }

  setCloudFiles(id: string, cloudFiles: Exclude<CloudFiles, null>): void {
    this.db.prepare('UPDATE folders SET cloud_files = ? WHERE id = ?').run(cloudFiles, id);
  }

  setSubfolders(id: string, on: boolean): void {
    this.db.prepare('UPDATE folders SET subfolders = ? WHERE id = ?').run(on ? 1 : 0, id);
  }

  /** Forgets a folder and every decision about its contents. Touches no file. */
  removeFolder(id: string): void {
    this.transaction(() => {
      const ids = this.items(id).map((item) => item.id);
      this.forget(ids);
      this.dropUnpacked(ids);
      this.db.prepare('DELETE FROM folders WHERE id = ?').run(id);
    });
  }

  items(folderId?: string): ItemRecord[] {
    const order = 'ORDER BY modified_ms DESC, path';
    const rows = folderId
      ? this.all(`SELECT * FROM items WHERE folder_id = ? ${order}`, folderId)
      : this.all(`SELECT * FROM items ${order}`);
    return rows.map(toRecord);
  }

  item(id: string): ItemRecord | undefined {
    const row = this.db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Row | undefined;
    return row && toRecord(row);
  }

  /** Brings a folder's rows in line with a fresh scan. Changed files lose their decision. */
  syncFolder(folderId: string, files: readonly ScannedFile[]): void {
    this.transaction(() => {
      const known = new Map(this.items(folderId).map((item) => [item.path, item]));
      const insert = this.db.prepare(
        `INSERT INTO items (id, folder_id, path, relative_path, name, size, mtime_ns,
           modified_ms, ino, dev, tree, partial) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const update = this.db.prepare(
        `UPDATE items SET size = ?, mtime_ns = ?, modified_ms = ?, ino = ?, dev = ?,
           sha256 = ?, fingerprint = CASE WHEN ? THEN NULL ELSE fingerprint END, tree = ?,
           partial = ?
         WHERE id = ?`,
      );
      const invalid: string[] = [];
      for (const file of files) {
        const old = known.get(file.path);
        if (!old) {
          insert.run(
            randomUUID(),
            folderId,
            file.path,
            file.relativePath,
            file.name,
            file.size,
            file.mtimeNs,
            file.modifiedMs,
            file.ino,
            file.dev,
            file.tree,
            file.partial ? 1 : 0,
          );
          continue;
        }
        known.delete(file.path);
        // Device numbers may differ after a remount, so they do not mean "changed".
        const changed =
          old.size !== file.size ||
          old.mtimeNs !== file.mtimeNs ||
          old.ino !== file.ino ||
          old.tree !== file.tree ||
          old.partial !== file.partial;
        update.run(
          file.size,
          file.mtimeNs,
          file.modifiedMs,
          file.ino,
          file.dev,
          changed ? null : old.sha256,
          changed ? 1 : 0,
          file.tree,
          file.partial ? 1 : 0,
          old.id,
        );
        if (changed) invalid.push(old.id);
      }
      const gone = [...known.values()].map((item) => item.id);
      this.forget([...invalid, ...gone]);
      const remove = this.db.prepare('DELETE FROM items WHERE id = ?');
      gone.forEach((id) => remove.run(id));
      this.dropUnpacked(gone);
    });
  }

  /** Drops decisions and undo entries that mention these items. */
  private forget(ids: readonly string[]): void {
    if (ids.length === 0) return;
    const dropped = new Set(ids);
    const removeDecision = this.db.prepare('DELETE FROM decisions WHERE item_id = ?');
    ids.forEach((id) => removeDecision.run(id));
    const update = this.db.prepare('UPDATE history SET batch = ? WHERE seq = ?');
    for (const row of this.all('SELECT seq, batch FROM history')) {
      const batch = JSON.parse(row.batch as string) as Batch;
      const changes = batch.changes.filter((c) => !dropped.has(c.itemId));
      if (changes.length === batch.changes.length) continue;
      update.run(JSON.stringify({ ...batch, changes }), row.seq as number);
    }
    this.db.exec(
      `DELETE FROM history WHERE json_array_length(batch, '$.changes') = 0
         AND json_extract(batch, '$.skippedGroupId') IS NULL
         AND json_extract(batch, '$.unpackedId') IS NULL`,
    );
  }

  discardDecision(id: string): void {
    this.transaction(() => this.forget([id]));
  }

  deleteItem(id: string): void {
    this.transaction(() => {
      this.forget([id]);
      this.db.prepare('DELETE FROM items WHERE id = ?').run(id);
      this.dropUnpacked([id]);
    });
  }

  /** A folder that is gone is not unpacked any more; its undo steps go too. */
  private dropUnpacked(ids: readonly string[]): void {
    const forget = this.db.prepare('DELETE FROM unpacked_folders WHERE id = ?');
    const steps = this.db.prepare(
      `DELETE FROM history WHERE json_extract(batch, '$.unpackedId') = ?
         AND json_array_length(batch, '$.changes') = 0`,
    );
    for (const id of ids) {
      forget.run(id);
      steps.run(id);
    }
  }

  updateIdentity(id: string, identity: FileIdentity, tree: string | null = null): void {
    this.db
      .prepare(
        `UPDATE items SET size = ?, mtime_ns = ?, ino = ?, dev = ?, tree = ?, sha256 = NULL,
           fingerprint = NULL WHERE id = ?`,
      )
      .run(identity.size, identity.mtimeNs, identity.ino, identity.dev, tree, id);
  }

  clearCache(): void {
    this.db.exec('UPDATE items SET sha256 = NULL, fingerprint = NULL');
  }

  session(): SessionState {
    return {
      decisions: Object.fromEntries(
        this.all('SELECT item_id, decision FROM decisions').map((r) => [
          r.item_id as string,
          r.decision as Decision,
        ]),
      ),
      skippedGroupIds: this.all('SELECT id FROM skipped_groups').map((r) => r.id as string),
      unpackedIds: this.all('SELECT id FROM unpacked_folders ORDER BY rowid').map(
        (r) => r.id as string,
      ),
      history: this.all('SELECT batch FROM history ORDER BY seq').map(
        (r) => JSON.parse(r.batch as string) as Batch,
      ),
    };
  }

  private setDecision(itemId: string, decision: Decision | null): void {
    if (decision) {
      this.db
        .prepare('INSERT OR REPLACE INTO decisions (item_id, decision) VALUES (?, ?)')
        .run(itemId, decision);
    } else {
      this.db.prepare('DELETE FROM decisions WHERE item_id = ?').run(itemId);
    }
  }

  commit(batch: Batch): void {
    this.transaction(() => {
      batch.changes.forEach((c) => this.setDecision(c.itemId, c.next));
      if (batch.skippedGroupId) {
        this.db
          .prepare('INSERT OR IGNORE INTO skipped_groups (id) VALUES (?)')
          .run(batch.skippedGroupId);
      }
      if (batch.unpackedId) {
        this.db
          .prepare('INSERT OR IGNORE INTO unpacked_folders (id) VALUES (?)')
          .run(batch.unpackedId);
      }
      this.db.prepare('INSERT INTO history (batch) VALUES (?)').run(JSON.stringify(batch));
    });
  }

  undo(): void {
    this.transaction(() => {
      const row = this.db
        .prepare('SELECT seq, batch FROM history ORDER BY seq DESC LIMIT 1')
        .get() as Row | undefined;
      if (!row) return;
      const batch = JSON.parse(row.batch as string) as Batch;
      batch.changes.forEach((c) => this.setDecision(c.itemId, c.previous));
      if (batch.skippedGroupId) {
        this.db.prepare('DELETE FROM skipped_groups WHERE id = ?').run(batch.skippedGroupId);
      }
      if (batch.unpackedId) {
        this.db.prepare('DELETE FROM unpacked_folders WHERE id = ?').run(batch.unpackedId);
      }
      this.db.prepare('DELETE FROM history WHERE seq = ?').run(row.seq as number);
    });
  }

  clearHistory(): void {
    this.db.exec('DELETE FROM history');
  }

  /** Starts over on the same folders. */
  resetSession(): void {
    this.db.exec(
      `DELETE FROM decisions; DELETE FROM skipped_groups; DELETE FROM unpacked_folders;
       DELETE FROM history;`,
    );
  }

  beginOperation(itemId: string, path: string): number {
    const result = this.db
      .prepare(
        `INSERT INTO operations (item_id, path, status, updated_at)
           VALUES (?, ?, 'in_progress', ?)`,
      )
      .run(itemId, path, Date.now());
    return Number(result.lastInsertRowid);
  }

  finishOperation(id: number, status: OperationStatus, error?: string): void {
    this.db
      .prepare('UPDATE operations SET status = ?, error = ?, updated_at = ? WHERE id = ?')
      .run(status, error ?? null, Date.now(), id);
  }

  unfinishedOperations(): { id: number; itemId: string; path: string }[] {
    return this.all(
      `SELECT id, item_id AS itemId, path FROM operations WHERE status = 'in_progress'`,
    ) as unknown as { id: number; itemId: string; path: string }[];
  }

  setHash(id: string, sha256: string): void {
    this.db.prepare('UPDATE items SET sha256 = ? WHERE id = ?').run(sha256, id);
  }

  fingerprint(id: string): ImageFingerprint | undefined {
    const row = this.db.prepare('SELECT fingerprint FROM items WHERE id = ?').get(id) as
      Row | undefined;
    return row?.fingerprint
      ? (JSON.parse(row.fingerprint as string) as ImageFingerprint)
      : undefined;
  }

  setFingerprint(id: string, fingerprint: ImageFingerprint): void {
    this.db
      .prepare('UPDATE items SET fingerprint = ? WHERE id = ?')
      .run(JSON.stringify(fingerprint), id);
  }
}
