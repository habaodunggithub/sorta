import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { SortaApi } from '../shared/api';

const invoke = (channel: string, ...args: unknown[]) =>
  ipcRenderer.invoke(`sorta:${channel}`, ...args);

const api: SortaApi = {
  load: () => invoke('load'),
  addFolder: () => invoke('add-folder'),
  // Only a File the user really dropped resolves to a path.
  addDroppedFolder: (file) => {
    const path = webUtils.getPathForFile(file);
    return path ? invoke('add-path', path) : Promise.resolve({ status: 'cancelled' });
  },
  commit: (batch) => invoke('commit', batch),
  undo: () => invoke('undo'),
  reset: () => invoke('reset'),
  confirmRemoval: (ids) => invoke('confirm-removal', ids),
  openTrash: () => invoke('open-trash'),
  readText: (id) => invoke('read-text', id),
  exactDuplicates: (ids) => invoke('exact-duplicates', ids),
  fingerprints: (ids) => invoke('fingerprints', ids),
  saveFingerprint: (id, print) => invoke('save-fingerprint', id, print),
  fileUrl: (id) => `sorta://app/file/${encodeURIComponent(id)}`,
  onScanProgress: (listener) => {
    const forward = (_event: unknown, found: number) => listener(found);
    ipcRenderer.on('sorta:scan-progress', forward);
    return () => ipcRenderer.removeListener('sorta:scan-progress', forward);
  },
};

contextBridge.exposeInMainWorld('sorta', api);
