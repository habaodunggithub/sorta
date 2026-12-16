import { execFile, spawn } from 'node:child_process';
import { homedir } from 'node:os';
import type { Application } from '../openWith';

// Full paths: a program found on PATH could be another one.
const OSASCRIPT = '/usr/bin/osascript';
const OPEN = '/usr/bin/open';
/** Sorta's own variables are not handed on. */
const ENV = { HOME: homedir(), PATH: '/usr/bin:/bin' };

/**
 * Asks the Mac (Launch Services, through JavaScript for Automation) which
 * applications open a file, the default one first. The file's path arrives as
 * an argument, never inside the script.
 */
const LISTER = `
ObjC.import('AppKit');
function run(argv) {
  const workspace = $.NSWorkspace.sharedWorkspace;
  const file = $.NSURL.fileURLWithPath(argv[0]);
  const preferred = workspace.URLForApplicationToOpenURL(file);
  const all = workspace.URLsForApplicationsToOpenURL(file);
  const names = $.NSFileManager.defaultManager;
  const apps = [];
  for (let i = 0; i < all.count; i += 1) {
    const path = all.objectAtIndex(i).path.js;
    apps.push({
      path: path,
      name: names.displayNameAtPath(path).js,
      isDefault: !preferred.isNil() && preferred.path.js === path,
    });
  }
  return JSON.stringify(apps);
}
`;

interface Listed {
  path: string;
  name: string;
  isDefault: boolean;
}

/** The applications in the lister's answer, the default one first, each once. */
export function parseApplications(output: string): Listed[] {
  let listed: unknown;
  try {
    listed = JSON.parse(output);
  } catch {
    return [];
  }
  if (!Array.isArray(listed)) return [];
  const apps = listed.filter(
    (app): app is Listed =>
      typeof app?.path === 'string' &&
      app.path.startsWith('/') &&
      typeof app.name === 'string' &&
      typeof app.isDefault === 'boolean',
  );
  const unique = apps.filter((app, i) => apps.findIndex((o) => o.path === app.path) === i);
  return unique
    .map((app) => ({ ...app, name: app.name.replace(/\.app$/i, '') }))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
}

function list(path: string): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile(
      OSASCRIPT,
      ['-l', 'JavaScript', '-e', LISTER, path],
      { encoding: 'utf8', timeout: 10_000, env: ENV },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    ),
  );
}

/** Installed applications registered for this file's type. */
export async function applicationsFor(path: string): Promise<Application[]> {
  return parseApplications(await list(path)).map((app) => ({
    id: app.path,
    name: app.name,
    isDefault: app.isDefault,
    open: () => launchApplication(app.path, path),
  }));
}

/**
 * Opens the file in one application. Rejects when it could not be started.
 * Both paths are absolute, so neither can be read as an option.
 */
export function launchApplication(application: string, path: string): Promise<void> {
  if (!application.startsWith('/') || !path.startsWith('/')) {
    return Promise.reject(new Error('Not an absolute path'));
  }
  return new Promise((resolve, reject) => {
    const child = spawn(OPEN, ['-a', application, path], { env: ENV, stdio: 'ignore' });
    child.on('error', reject);
    child.on('exit', (code) => (code ? reject(new Error(`open exited with ${code}`)) : resolve()));
  });
}
