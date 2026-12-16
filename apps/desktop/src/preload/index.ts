import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { SortaApi } from '@sorta/ui/api';

const invoke = (channel: string, ...args: unknown[]) =>
  ipcRenderer.invoke(`sorta:${channel}`, ...args);

function subscribe<A extends unknown[]>(channel: string, listener: (...args: A) => void) {
  const forward = (_event: unknown, ...args: unknown[]) => listener(...(args as A));
  ipcRenderer.on(`sorta:${channel}`, forward);
  return () => {
    ipcRenderer.removeListener(`sorta:${channel}`, forward);
  };
}

const api: SortaApi = {
  load: (folderId) => invoke('load', folderId),
  cancelScan: () => invoke('cancel-scan'),
  addFolder: () => invoke('add-folder'),
  // Only a File the user really dropped resolves to a path.
  addDroppedFolder: (file) => {
    const path = webUtils.getPathForFile(file);
    return path ? invoke('add-path', path) : Promise.resolve({ status: 'cancelled' });
  },
  removeFolder: (id) => invoke('remove-folder', id),
  setSubfolders: (id, on) => invoke('set-subfolders', id, on),
  setCloudFiles: (id, download) => invoke('set-cloud-files', id, download),
  commit: (batch) => invoke('commit', batch),
  undo: () => invoke('undo'),
  resetSession: () => invoke('reset-session'),
  clearCache: () => invoke('clear-cache'),
  preflight: (ids) => invoke('preflight', ids),
  confirmRemoval: (ids) => invoke('confirm-removal', ids),
  openTrash: () => invoke('open-trash'),
  showInFolder: (id) => invoke('show-in-folder', id),
  openWithApps: (id) => invoke('open-with-apps', id),
  openWith: (id, appId) => invoke('open-with', id, appId),
  readText: (id) => invoke('read-text', id),
  exactDuplicates: (ids) => invoke('exact-duplicates', ids),
  fingerprints: (ids) => invoke('fingerprints', ids),
  saveFingerprint: (id, print) => invoke('save-fingerprint', id, print),
  inspectItem: (id) => invoke('inspect-item', id),
  inspectPick: (type) => invoke('inspect-pick', type),
  fileUrl: (id) => `sorta://app/file/${encodeURIComponent(id)}`,
  onScanProgress: (listener) => subscribe('scan-progress', listener),
  onRemovalProgress: (listener) => subscribe('removal-progress', listener),
  setDark: (dark) => void invoke('set-dark', dark),
};

contextBridge.exposeInMainWorld('sorta', api);
