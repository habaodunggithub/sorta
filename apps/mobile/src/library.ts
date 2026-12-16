import {
  extensionOf,
  foldersOverlap,
  isRunnableName,
  kindOfExtension,
  readZipDirectory,
  type DataItem,
  type ImageFingerprint,
} from '@sorta/core';
import type {
  AddFolderResult,
  Albums,
  Blocker,
  DeviceApi,
  Folder,
  Listing,
  ScanProgress,
  Snapshot,
  SortaApi,
} from '@sorta/ui/api';
import type { Database } from './db';
import type { Device, PickedContainer, ScanSource } from './device';
import { removeToTrash } from './removal';
import { Store, type ItemRecord, type SourceRecord } from './store';

const TEXT_LIMIT = 64 * 1024;
const DOCX_LIMIT = 20 * 1024 * 1024;

/** The one source that is not a folder: every photo, video and audio file. */
export const LIBRARY_NAME = 'Photo library';
const isLibrary = (source: SourceRecord) => source.kind === 'media' && source.path === '';

const PRIMARY = 'external_primary';

export type PhoneSystem = 'android' | 'ios';

const displayPath = (source: SourceRecord, system: PhoneSystem): string => {
  if (system === 'ios') {
    if (isLibrary(source)) return 'All photos and videos on this iPhone';
    return source.kind === 'media' ? `Albums/${source.name}` : `Files/${source.name}`;
  }
  if (isLibrary(source)) return 'All photos, videos and audio on this phone';
  const storage = source.volume === PRIMARY ? 'Internal storage' : 'SD card';
  return `${storage}/${source.path}`;
};

/** For the overlap rule: a folder, told apart from the same path on another volume. */
const folderKey = (volume: string, path: string) => `/${volume}/${path}`;

const toBytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

function toDataItem(item: ItemRecord): DataItem {
  const ext = extensionOf(item.name);
  return {
    id: item.id,
    folderId: item.sourceId,
    name: item.name,
    ext,
    kind: kindOfExtension(ext),
    size: item.size,
    modifiedMs: item.modifiedMs,
    relativePath: item.relativePath,
  };
}

const FOLDER_PREFIX = 'folder:';
const folderId = (sourceId: string, relativePath: string) =>
  `${FOLDER_PREFIX}${sourceId}:${relativePath}`;

/**
 * The directories below each source, as items of their own, so that Swipe can
 * go one level at a time. Android has no Trash for a directory: they can be
 * unpacked, kept or skipped, never moved whole.
 */
export function folderItems(files: readonly DataItem[]): DataItem[] {
  const folders = new Map<string, DataItem>();
  for (const file of files) {
    const parts = file.relativePath.split('/');
    for (let depth = 1; depth < parts.length; depth += 1) {
      const relativePath = parts.slice(0, depth).join('/');
      const id = folderId(file.folderId, relativePath);
      const folder = folders.get(id) ?? {
        id,
        folderId: file.folderId,
        name: parts[depth - 1]!,
        ext: '',
        kind: 'folder' as const,
        size: 0,
        modifiedMs: 0,
        relativePath,
        partial: true,
      };
      folder.size += file.size;
      folder.modifiedMs = Math.max(folder.modifiedMs, file.modifiedMs);
      folders.set(id, folder);
    }
  }
  return [...folders.values()];
}

/** What lies below a folder item, as the inspector lists a folder. */
function folderListing(folder: DataItem, files: readonly DataItem[]): Listing {
  const prefix = `${folder.relativePath}/`;
  const entries: Listing['entries'] = [];
  const directories = new Set<string>();
  for (const file of files) {
    if (file.folderId !== folder.folderId || !file.relativePath.startsWith(prefix)) continue;
    const path = file.relativePath.slice(prefix.length);
    entries.push({ path, size: file.size, directory: false });
    const parts = path.split('/');
    for (let depth = 1; depth < parts.length; depth += 1) {
      directories.add(parts.slice(0, depth).join('/'));
    }
  }
  for (const path of directories) entries.push({ path, size: 0, directory: true });
  return { name: folder.name, type: 'folder', entries, note: '' };
}

export interface MobileOptions {
  device: Device;
  database: () => Promise<Database>;
  /** Where the app's own content is served from. */
  origin: string;
  /** Text of a DOCX file. */
  docxText: (data: ArrayBuffer) => Promise<string>;
  newId?: () => string;
  /** Absent: Android. */
  system?: PhoneSystem;
}

/** The interface's view of the phone: what the desktop app's main process does. */
export function createMobileApi(options: MobileOptions): SortaApi {
  const { device, origin, docxText, newId = () => crypto.randomUUID() } = options;
  const system = options.system ?? 'android';
  const noPhotos =
    system === 'ios'
      ? 'Sorta cannot see your photos. Allow access in Settings › Sorta › Photos.'
      : 'Sorta cannot see your photos. Allow photo access in Android settings.';
  const unavailable = new Set<string>();
  const progress = new Set<(value: ScanProgress) => void>();
  device.onScanProgress((value) => progress.forEach((listener) => listener(value)));

  let opened: Promise<Store> | undefined;
  const open = () => (opened ??= options.database().then(Store.open));

  /** Scans run one at a time; a new one stops the one before. */
  let scanning: Promise<unknown> = Promise.resolve();
  let running = false;

  /** false when the scan was cancelled. */
  function scan(sources: SourceRecord[]): Promise<boolean> {
    if (running) void device.cancelScan();
    const next = scanning.then(async () => {
      if (sources.length === 0) return true;
      running = true;
      try {
        const store = await open();
        const wanted: ScanSource[] = sources.map(({ id, kind, volume, path, treeUri }) => ({
          id,
          kind,
          volume,
          path,
          treeUri,
        }));
        const result = await device.scan(wanted);
        if (result.cancelled) return false;
        for (const found of result.sources) {
          // Keep the old rows and decisions: access may come back.
          if (!found.available) unavailable.add(found.id);
          else {
            unavailable.delete(found.id);
            await store.syncSource(found.id, found.files);
          }
        }
        // Moves cut short by the app closing: the scan has shown what is still there.
        await store.finishOperations(store.unfinishedOperations());
        return true;
      } finally {
        running = false;
      }
    });
    scanning = next.catch(() => {});
    return next;
  }

  /**
   * A file of the photo library that also lies in an added folder is shown once,
   * as part of that folder.
   */
  function visibleItems(store: Store): ItemRecord[] {
    const sources = store.sources();
    const folders = sources.filter((s) => !isLibrary(s) && !unavailable.has(s.id));
    const library = new Set(sources.filter(isLibrary).map((s) => s.id));
    const inFolder = (item: ItemRecord) =>
      folders.some(
        (folder) =>
          folder.volume === item.volume &&
          (item.directory === folder.path ||
            (folder.subfolders && item.directory.startsWith(`${folder.path}/`))),
      );
    return store
      .items()
      .filter((item) => !unavailable.has(item.sourceId))
      .filter((item) => !(library.has(item.sourceId) && inFolder(item)))
      .sort((a, b) => b.modifiedMs - a.modifiedMs);
  }

  async function snapshot(): Promise<Snapshot> {
    const store = await open();
    const folders: Folder[] = store.sources().map((source) => ({
      id: source.id,
      name: source.name,
      path: displayPath(source, system),
      available: !unavailable.has(source.id),
      subfolders: source.subfolders,
      fixedSubfolders: isLibrary(source),
    }));
    return { folders, items: await allItems(store), session: store.session() };
  }

  /**
   * The files Swipe and the other screens see, and the folders they lie in. The
   * whole photo library is not a folder: it stays one flat list.
   */
  async function allItems(store: Store): Promise<DataItem[]> {
    const files = visibleItems(store).map(toDataItem);
    const library = new Set(
      store
        .sources()
        .filter(isLibrary)
        .map((s) => s.id),
    );
    return [...files, ...folderItems(files.filter((file) => !library.has(file.folderId)))];
  }

  /** Stops looking at a source: its records, its grant and what native holds. */
  async function forget(source: SourceRecord): Promise<void> {
    await (await open()).removeSource(source.id);
    unavailable.delete(source.id);
    await device.forget(source.id);
    if (source.treeUri) await device.releaseFolder(source.treeUri);
  }

  /** Adds a source and reads it; forgotten again if the user cancels the scan. */
  async function add(source: Omit<SourceRecord, 'order' | 'subfolders'>): Promise<AddFolderResult> {
    const store = await open();
    const record = await store.addSource(source);
    let finished = false;
    try {
      finished = await scan([record]);
    } finally {
      if (!finished) await forget(record);
    }
    if (!finished) return { status: 'cancelled' };
    return { status: 'added', folderId: record.id, snapshot: await snapshot() };
  }

  const overlaps = (sources: SourceRecord[], volume: string, path: string) =>
    sources.some(
      (s) => !isLibrary(s) && foldersOverlap(folderKey(s.volume, s.path), folderKey(volume, path)),
    );
  /**
   * iOS: a photo can be in several albums, and every album is part of the whole
   * library, so the library and albums cannot be added together.
   */
  const albumOverlaps = (sources: SourceRecord[], library: boolean) =>
    system === 'ios' &&
    sources.some((s) => s.kind === 'media' && (library ? !isLibrary(s) : isLibrary(s)));
  const OVERLAP: AddFolderResult = {
    status: 'rejected',
    reason: 'This folder overlaps one you already added.',
  };
  const LIBRARY_ADDED: AddFolderResult = {
    status: 'rejected',
    reason: 'All your photos are already added, this album included.',
  };
  const ALBUMS_ADDED: AddFolderResult = {
    status: 'rejected',
    reason: 'Remove the albums you added first: all your photos include them.',
  };

  const url = (route: string, id: string) => `${origin}/_sorta/${route}/${encodeURIComponent(id)}`;

  async function zipListing(name: string, handle: string): Promise<Listing> {
    const listing: Listing = { name, type: 'zip', entries: [], note: '' };
    try {
      listing.entries = await readZipDirectory(
        async (offset, length) => toBytes(await device.readRange(handle, offset, length)),
        await device.fileSize(handle),
      );
      listing.note = 'Directory metadata only; nothing is extracted.';
    } catch (error) {
      listing.note = error instanceof Error ? error.message : 'Unable to read ZIP.';
    }
    return listing;
  }

  const phone: DeviceApi = {
    system,
    async albums(): Promise<Albums> {
      const access = await device.requestAccess();
      const state = await device.state();
      if (access === 'none' && !state.allFiles) {
        return { problem: noPhotos };
      }
      const sources = (await open()).sources();
      const albums = (await device.albums()).map(({ volume, path, count, name }) => ({
        id: `${volume}:${path}`,
        name: name ?? path.split('/').at(-1)!,
        // An iOS album is not a folder: its name is all there is to show.
        path: name ?? path,
        count,
        added: sources.some((s) => !isLibrary(s) && s.volume === volume && s.path === path),
      }));
      return { albums, canShowMore: !state.allFiles && state.canAskAllFiles };
    },

    async addLibrary(albumId) {
      const access = await device.requestAccess();
      const state = await device.state();
      if (access === 'none' && !state.allFiles) {
        return { status: 'rejected', reason: noPhotos };
      }
      const sources = (await open()).sources();
      if (albumId === null) {
        if (sources.some(isLibrary)) return OVERLAP;
        if (albumOverlaps(sources, true)) return ALBUMS_ADDED;
        return add({ id: newId(), kind: 'media', volume: '', path: '', name: LIBRARY_NAME });
      }
      const at = albumId.indexOf(':');
      const volume = albumId.slice(0, at);
      const path = albumId.slice(at + 1);
      if (overlaps(sources, volume, path)) return OVERLAP;
      if (albumOverlaps(sources, false)) return LIBRARY_ADDED;
      const named =
        system === 'ios'
          ? (await device.albums()).find((a) => a.volume === volume && a.path === path)?.name
          : undefined;
      const name = named ?? path.split('/').at(-1)!;
      return add({ id: newId(), kind: 'media', volume, path, name });
    },

    async requestAllFiles() {
      return (await device.requestAllFiles()).allFiles;
    },

    async openExternally(itemId) {
      const item = (await open()).item(itemId);
      if (!item) return 'This file is no longer there';
      if (isRunnableName(item.name)) return 'Sorta does not run programs. Use Show in folder.';
      return device.open(itemId);
    },

    cardUrl: (id) => url('card', id),
    thumbUrl: (id) => url('thumb', id),
    onBack: (listener) => device.onBack(listener),
    exit: () => void device.exit(),
    setDark: (dark) => void device.theme(dark),
    haptic: () => void device.haptic(),
  };

  return {
    device: phone,

    async load(folderId) {
      const store = await open();
      await scan(store.sources().filter((s) => !folderId || s.id === folderId));
      return snapshot();
    },

    cancelScan: async () => void (await device.cancelScan()),

    async addFolder() {
      const picked = await device.pickFolder();
      if (!picked) return { status: 'cancelled' };
      if ('problem' in picked) return { status: 'rejected', reason: picked.problem };
      const { treeUri, volume, path, name } = picked;
      const sources = (await open()).sources();
      // The grant is shared by every source using the same folder, so it stays.
      if (overlaps(sources, volume, path)) return OVERLAP;
      return add({ id: newId(), kind: 'tree', volume, path, name, treeUri });
    },

    // Nothing can be dropped onto a phone app.
    addDroppedFolder: async () => ({ status: 'cancelled' }),

    async removeFolder(folderId) {
      const source = (await open()).sources().find((s) => s.id === folderId);
      if (source) await forget(source);
      return snapshot();
    },

    setSubfolders: async (folderId, on) => (await open()).setSubfolders(folderId, on),
    commit: async (batch) => (await open()).commit(batch),
    undo: async () => (await open()).undo(),

    async resetSession() {
      await (await open()).resetSession();
      return snapshot();
    },

    async clearCache() {
      await (await open()).clearCache();
      await device.clearCache();
    },

    async preflight(itemIds) {
      const store = await open();
      const known = itemIds.filter((id) => store.item(id));
      const answers = await device.canTrash(known);
      const state = await device.state();
      return known.flatMap((itemId): Blocker[] => {
        if (unavailable.has(store.item(itemId)!.sourceId)) {
          return [{ itemId, reason: 'Its folder cannot be read right now.' }];
        }
        if (answers[itemId] === 'yes') return [];
        if (answers[itemId] === 'access') {
          return [
            {
              itemId,
              reason: 'Android moves documents to Trash only when Sorta may access all files.',
              needsAccess: state.canAskAllFiles,
            },
          ];
        }
        return [{ itemId, reason: 'The system Trash is not available for this file.' }];
      });
    },

    async confirmRemoval(itemIds) {
      const store = await open();
      const results = await removeToTrash(store, device, itemIds);
      return { results, snapshot: await snapshot() };
    },

    // Android has no screen for the Trash that another app may open.
    openTrash: async () => false,
    showInFolder: (itemId) => device.reveal(itemId),
    openWithApps: async () => ({ problem: 'Use the system chooser' }),
    openWith: async () => null,

    async readText(itemId) {
      const item = (await open()).item(itemId);
      if (!item) return '';
      const ext = extensionOf(item.name);
      if (ext === 'docx') {
        if (item.size > DOCX_LIMIT) return '';
        return fetch(url('file', itemId))
          .then((response) => response.arrayBuffer())
          .then(docxText)
          .then((text) => text.slice(0, TEXT_LIMIT))
          .catch(() => '');
      }
      if (kindOfExtension(ext) !== 'text') return '';
      return device.text(itemId, TEXT_LIMIT).catch(() => '');
    },

    async exactDuplicates(itemIds) {
      const store = await open();
      const bySize = new Map<number, ItemRecord[]>();
      for (const id of itemIds) {
        const item = store.item(id);
        if (!item || item.size === 0) continue;
        bySize.set(item.size, [...(bySize.get(item.size) ?? []), item]);
      }
      const byHash = new Map<string, string[]>();
      for (const candidates of bySize.values()) {
        if (candidates.length < 2) continue;
        for (const { id } of candidates) {
          let hash = store.cached(id).sha256;
          if (!hash) {
            hash = (await device.sha256(id).catch(() => null)) ?? undefined;
            if (!hash) continue;
            await store.setCached(id, { sha256: hash });
          }
          byHash.set(hash, [...(byHash.get(hash) ?? []), id]);
        }
      }
      return [...byHash.values()].filter((set) => set.length > 1);
    },

    async fingerprints(itemIds) {
      const store = await open();
      return Object.fromEntries(
        itemIds.flatMap((id) => {
          const { fingerprint } = store.cached(id);
          return fingerprint ? [[id, fingerprint]] : [];
        }),
      );
    },

    async saveFingerprint(itemId, fingerprint) {
      const store = await open();
      const item = store.item(itemId);
      // Made from a thumbnail: the sizes that matter are the original's.
      const print: ImageFingerprint =
        item && item.width > 0 && item.height > 0
          ? { ...fingerprint, width: item.width, height: item.height }
          : fingerprint;
      await store.setCached(itemId, { fingerprint: print });
      return print;
    },

    async inspectItem(itemId) {
      if (itemId.startsWith(FOLDER_PREFIX)) {
        const items = await allItems(await open());
        const folder = items.find((item) => item.id === itemId);
        return folder
          ? folderListing(
              folder,
              items.filter((i) => i.kind !== 'folder'),
            )
          : null;
      }
      const item = (await open()).item(itemId);
      if (!item || extensionOf(item.name) !== 'zip') return null;
      return zipListing(item.name, itemId);
    },

    async inspectPick(type) {
      const picked: PickedContainer | null = await device.pickContainer(type);
      if (!picked) return null;
      if (picked.handle) return zipListing(picked.name, picked.handle);
      return {
        name: picked.name,
        type: 'folder',
        entries: picked.entries ?? [],
        note: picked.note ?? '',
      };
    },

    fileUrl: (id) => url('file', id),
    onScanProgress(listener) {
      progress.add(listener);
      return () => void progress.delete(listener);
    },
    onRemovalProgress: (listener) => device.onRemovalProgress(listener),
  };
}
