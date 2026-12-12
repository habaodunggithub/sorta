import { execFile, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AppChoice } from '@sorta/ui/api';

/** An application offered for one file. */
export interface Application extends AppChoice {
  /** Rejects when it could not be started. */
  open: () => Promise<void>;
}

/** Variables an AppImage points into itself; other programs must not inherit that. */
const PATH_LISTS = ['PATH', 'XDG_DATA_DIRS', 'LD_LIBRARY_PATH', 'GSETTINGS_SCHEMA_DIR'];

/** The environment to start other programs with. */
export function childEnvironment(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const clean = { ...env };
  const own = env['APPDIR'];
  if (!own) return clean;
  for (const name of PATH_LISTS) {
    const rest = clean[name]?.split(':').filter((part) => part && !part.startsWith(own));
    if (rest?.length) clean[name] = rest.join(':');
    else delete clean[name];
  }
  delete clean['APPDIR'];
  delete clean['APPIMAGE'];
  return clean;
}

function gio(args: string[]): Promise<string> {
  // Untranslated output, so that it can be read.
  const env = { ...childEnvironment(), LC_ALL: 'C' };
  return new Promise((resolve, reject) =>
    execFile('gio', args, { env, timeout: 10_000 }, (error, stdout) =>
      error ? reject(error) : resolve(stdout),
    ),
  );
}

/** Desktop file IDs listed by `gio mime <type>`, the default one first. */
export function parseMimeApps(output: string): { id: string; isDefault: boolean }[] {
  const preferred = output.match(/^Default application for .*: (\S+\.desktop)\s*$/m)?.[1];
  const listed = [...output.matchAll(/^\s+(\S+\.desktop)\s*$/gm)].map((match) => match[1]!);
  const ids = [...new Set(preferred ? [preferred, ...listed] : listed)];
  return ids.map((id) => ({ id, isDefault: id === preferred }));
}

function applicationFolders(env: NodeJS.ProcessEnv): string[] {
  const home = env['XDG_DATA_HOME'] || join(homedir(), '.local/share');
  const system = env['XDG_DATA_DIRS'] || '/usr/local/share:/usr/share';
  const flatpak = [join(home, 'flatpak/exports/share'), '/var/lib/flatpak/exports/share'];
  return [home, ...system.split(':'), ...flatpak]
    .filter(Boolean)
    .map((folder) => join(folder, 'applications'));
}

async function desktopEntry(id: string): Promise<{ file: string; name: string } | null> {
  for (const folder of applicationFolders(childEnvironment())) {
    const file = join(folder, id);
    const content = await readFile(file, 'utf8').catch(() => null);
    if (content === null) continue;
    const entry = content.split(/^\[/m).find((section) => section.startsWith('Desktop Entry]'));
    if (!entry || /^Hidden\s*=\s*true/m.test(entry)) return null;
    return { file, name: entry.match(/^Name\s*=\s*(.+)$/m)?.[1]?.trim() ?? id };
  }
  return null;
}

/** Installed applications registered for this file's type. */
export async function applicationsFor(path: string): Promise<Application[]> {
  const info = await gio(['info', '-a', 'standard::content-type', path]);
  const type = info.match(/standard::content-type: (\S+)/)?.[1];
  if (!type) return [];
  const apps = await Promise.all(
    parseMimeApps(await gio(['mime', type])).map(async ({ id, isDefault }) => {
      const entry = await desktopEntry(id);
      if (!entry) return null;
      const open = () => launchApplication(entry.file, path);
      return { id, isDefault, name: entry.name, open };
    }),
  );
  // Two desktop files can describe one application; the first is the preferred one.
  const found = apps.filter((app) => app !== null);
  return found.filter((app, i) => found.findIndex((other) => other.name === app.name) === i);
}

/** Starts an application on a file. Rejects when it could not be started. */
export function launchApplication(desktopFile: string, path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('gio', ['launch', desktopFile, path], {
      env: childEnvironment(),
      detached: true,
      stdio: 'ignore',
    });
    // gio returns quickly; a slow one has started the application and stayed.
    const settled = setTimeout(resolve, 3000);
    child.on('error', (error) => {
      clearTimeout(settled);
      reject(error);
    });
    child.on('exit', (code) => {
      clearTimeout(settled);
      if (code) reject(new Error(`gio launch exited with ${code}`));
      else resolve();
    });
    child.unref();
  });
}
