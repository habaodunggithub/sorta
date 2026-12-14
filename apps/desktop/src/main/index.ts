import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  screen,
  session,
  shell,
} from 'electron';
import { extensionOf, type Batch, type ImageFingerprint } from '@sorta/core';
import type { AddFolderResult, AppChoice, Listing, RemovalReport } from '@sorta/ui/api';
import { exactDuplicates, readText } from './content';
import { Store } from './db';
import createHeicWorker from './heic.worker?nodeWorker';
import { listFolder, listZip } from './inspect';
import { Library } from './library';
import { applicationsFor as macApplicationsFor } from './macos/openWith';
import { isRunnable, locateItem } from './open';
import { applicationsFor } from './openWith';
import { Pictures } from './pictures';
import { APP_ORIGIN, handleProtocol, registerScheme } from './protocol';
import { preflight, reconcileOperations, removeToTrash } from './removal';
import { plainTrash } from './trash';
import { fitWindow, titleBar } from './window';
import { closeHiddenLister } from './windows/hidden';
import { applicationsFor as windowsApplicationsFor } from './windows/openWith';
import { recycleBinRules } from './windows/recycleBin';

const devUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
const windows = process.platform === 'win32';
const mac = process.platform === 'darwin';
const listApplications = windows
  ? windowsApplicationsFor
  : mac
    ? macApplicationsFor
    : applicationsFor;
// A Mac's Trash, like Linux's, keeps an item or refuses it: it never deletes for good.
const trashRules = windows ? recycleBinRules() : plainTrash;
const openTrash = mac
  ? () => shell.openPath(join(homedir(), '.Trash')).then((problem) => problem === '')
  : () =>
      shell.openExternal(windows ? 'shell:RecycleBinFolder' : 'trash:///').then(
        () => true,
        () => false,
      );
let window: BrowserWindow | null = null;

registerScheme();

function createWindow(): void {
  const { zoom, ...size } = fitWindow(screen.getPrimaryDisplay().workAreaSize);
  window = new BrowserWindow({
    ...size,
    backgroundColor: '#e6ebdf',
    title: 'Sorta',
    icon: join(import.meta.dirname, '../../build/icon.png'),
    show: false,
    ...(windows && { titleBarStyle: 'hidden', titleBarOverlay: titleBar(false) }),
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      zoomFactor: zoom,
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

  const chooseFolder = async (title: string, filters?: Electron.FileFilter[]) => {
    const picked = await dialog.showOpenDialog(window!, {
      title,
      filters,
      properties: [filters ? 'openFile' : 'openDirectory'],
    });
    return picked.canceled ? undefined : picked.filePaths[0];
  };

  handle('load', (folderId?: string) => library.rescan(folderId));
  handle('cancel-scan', () => library.cancel());
  handle('add-folder', async (): Promise<AddFolderResult> => {
    const path = await chooseFolder('Choose folder');
    return path ? library.addFolder(path) : { status: 'cancelled' };
  });
  handle('add-path', (path: string) => library.addFolder(path));
  handle('remove-folder', (id: string) => library.removeFolder(id));
  handle('set-subfolders', (id: string, on: boolean) => store.setSubfolders(id, on));
  handle('set-cloud-files', (id: string, download: boolean) => library.setCloudFiles(id, download));
  handle('commit', (batch: Batch) => store.commit(batch));
  handle('undo', () => store.undo());
  handle('reset-session', () => {
    store.resetSession();
    return library.snapshot();
  });
  handle('clear-cache', () => store.clearCache());
  handle('preflight', (ids: string[]) => preflight(store, ids, trashRules));
  handle('confirm-removal', async (ids: string[]): Promise<RemovalReport> => {
    const results = await removeToTrash(
      store,
      ids,
      (path) => shell.trashItem(path),
      (done, total) => window?.webContents.send('sorta:removal-progress', done, total),
      trashRules,
    );
    return { results, snapshot: library.snapshot() };
  });
  handle('open-trash', openTrash);
  handle('show-in-folder', async (id: string) => {
    const item = await locateItem(store, id);
    if (item) shell.showItemInFolder(item.path);
    return !!item;
  });
  /** The file to hand to another program, or why it may not be. */
  const openable = async (id: string): Promise<{ path: string } | { problem: string }> => {
    const item = await locateItem(store, id);
    if (!item) return { problem: 'This file is no longer there' };
    if (item.tree === null && (await isRunnable(item.path))) {
      return { problem: 'Sorta does not run programs. Use Show in folder.' };
    }
    return { path: item.path };
  };
  handle('open-with-apps', async (id: string) => {
    const target = await openable(id);
    if ('problem' in target) return target;
    const apps: AppChoice[] = (await listApplications(target.path)).map(
      ({ id, name, isDefault }) => ({ id, name, isDefault }),
    );
    return { apps };
  });
  handle('open-with', async (id: string, appId: string): Promise<string | null> => {
    const target = await openable(id);
    if ('problem' in target) return target.problem;
    // Only an application offered for this file, never a path from the page.
    const chosen = (await listApplications(target.path)).find((app) => app.id === appId);
    if (!chosen) return 'That application is not available';
    return chosen.open().then(
      () => null,
      () => `${chosen.name} could not be started`,
    );
  });
  // The window's own buttons and dialogs follow the theme of the interface.
  handle('set-dark', (dark: boolean) => {
    nativeTheme.themeSource = dark ? 'dark' : 'light';
    if (windows) window?.setTitleBarOverlay(titleBar(dark));
  });
  handle('inspect-item', async (id: string): Promise<Listing | null> => {
    const item = await locateItem(store, id);
    if (!item) return null;
    if (item.tree !== null) return listFolder(item.path);
    return extensionOf(item.name) === 'zip' ? listZip(item.path) : null;
  });
  handle('inspect-pick', async (type: Listing['type']): Promise<Listing | null> => {
    const path =
      type === 'zip'
        ? await chooseFolder('Open ZIP', [{ name: 'ZIP archive', extensions: ['zip'] }])
        : await chooseFolder('Open folder');
    if (!path) return null;
    return type === 'zip' ? listZip(path) : listFolder(path);
  });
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
  const library = new Library(store, (progress) =>
    window?.webContents.send('sorta:scan-progress', progress),
  );

  // A Mac keeps its menu bar: without it, Quit, Hide and Copy have no shortcut.
  Menu.setApplicationMenu(
    mac
      ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
      : null,
  );
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, allow) =>
    allow(false),
  );
  const pictures = new Pictures(
    () => createHeicWorker({}),
    ({ data, width, height }) =>
      nativeImage.createFromBitmap(Buffer.from(data.buffer), { width, height }).toJPEG(92),
  );
  handleProtocol(
    store,
    join(import.meta.dirname, '../renderer'),
    (item) => pictures.jpeg(item),
    devUrl && new URL(devUrl).origin,
  );
  registerIpc(store, library);
  createWindow();
  app.on('will-quit', () => {
    pictures.close();
    closeHiddenLister();
    store.close();
  });
}

// Matches the installer's shortcuts, so the taskbar shows one Sorta.
if (windows) app.setAppUserModelId('app.sorta.desktop');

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
