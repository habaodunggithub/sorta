import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } from 'electron';
import type { Batch, ImageFingerprint } from '@sorta/core';
import type { AddFolderResult, RemovalReport } from '../shared/api';
import { exactDuplicates, readText } from './content';
import { Store } from './db';
import { Library } from './library';
import { APP_ORIGIN, handleProtocol, registerScheme } from './protocol';
import { reconcileOperations, removeToTrash } from './removal';

const devUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
let window: BrowserWindow | null = null;

registerScheme();

function createWindow(): void {
  window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 720,
    backgroundColor: '#e6ebdf',
    title: 'Sorta',
    icon: join(import.meta.dirname, '../../build/icon.png'),
    show: false,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  window.once('ready-to-show', () => window?.show());
  window.on('closed', () => (window = null));
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  void window.loadURL(devUrl ?? `${APP_ORIGIN}/index.html`);
}

function registerIpc(store: Store, library: Library): void {
  const origin = devUrl ? new URL(devUrl).origin : APP_ORIGIN;
  const handle = <A extends unknown[]>(channel: string, listener: (...args: A) => unknown) => {
    ipcMain.handle(`sorta:${channel}`, (event, ...args) => {
      if (!event.senderFrame?.url.startsWith(`${origin}/`)) throw new Error('Unknown sender');
      return listener(...(args as A));
    });
  };

  handle('load', () => library.rescan());
  handle('add-folder', async (): Promise<AddFolderResult> => {
    const picked = await dialog.showOpenDialog(window!, {
      title: 'Choose folder',
      properties: ['openDirectory'],
    });
    const path = picked.filePaths[0];
    return picked.canceled || !path ? { status: 'cancelled' } : library.addFolder(path);
  });
  handle('add-path', (path: string) => library.addFolder(path));
  handle('commit', (batch: Batch) => store.commit(batch));
  handle('undo', () => store.undo());
  handle('reset', () => {
    store.reset();
    return library.snapshot();
  });
  handle('confirm-removal', async (ids: string[]): Promise<RemovalReport> => {
    const counts = await removeToTrash(store, ids, (path) => shell.trashItem(path));
    return { ...counts, snapshot: library.snapshot() };
  });
  handle('open-trash', () =>
    shell.openExternal('trash:///').then(
      () => true,
      () => false,
    ),
  );
  handle('read-text', (id: string) => readText(store, id));
  handle('exact-duplicates', (ids: string[]) => exactDuplicates(store, ids));
  handle('fingerprints', (ids: string[]) =>
    Object.fromEntries(
      ids.flatMap((id) => {
        const print = store.fingerprint(id);
        return print ? [[id, print]] : [];
      }),
    ),
  );
  handle('save-fingerprint', (id: string, print: ImageFingerprint) =>
    store.setFingerprint(id, print),
  );
}

async function start(): Promise<void> {
  await app.whenReady();
  const data = app.getPath('userData');
  mkdirSync(data, { recursive: true });
  const store = new Store(join(data, 'sorta.db'));
  await reconcileOperations(store);
  const library = new Library(store, (found) =>
    window?.webContents.send('sorta:scan-progress', found),
  );

  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, allow) =>
    allow(false),
  );
  handleProtocol(store, join(import.meta.dirname, '../renderer'), devUrl && new URL(devUrl).origin);
  registerIpc(store, library);
  createWindow();
  app.on('will-quit', () => store.close());
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    window?.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  void start();
} else {
  app.quit();
}
