import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const TIMEOUT_MS = 30_000;

/** A program of Windows itself, by its full path: PATH may offer another of the same name. */
export const systemProgram = (name: string): string =>
  join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', name);

/** Windows PowerShell is part of every Windows 10 and 11. */
const program = () => systemProgram('WindowsPowerShell/v1.0/powershell.exe');

const ARGS = [
  '-NoLogo',
  '-NoProfile',
  '-NonInteractive',
  '-STA',
  '-Command',
  '& ([ScriptBlock]::Create($env:SORTA_SCRIPT))',
];

// The script and its values travel in the environment, so no file name needs quoting.
// A SORTA_ variable that Sorta itself was started with must not pass for one of them.
const environment = (script: string, values: Record<string, string> = {}) => ({
  ...Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('SORTA_')),
  ),
  ...values,
  SORTA_SCRIPT: script,
});

/** Runs a script once and returns what it printed. */
export function powershell(script: string, values?: Record<string, string>): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile(
      program(),
      ARGS,
      { env: environment(script, values), timeout: TIMEOUT_MS, windowsHide: true },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    ),
  );
}

interface Waiting {
  resolve: (line: string) => void;
  reject: (error: Error) => void;
}

/** A script that stays running and answers each line it is given with one line. */
export class LineService {
  private child?: ChildProcessWithoutNullStreams;
  private readonly waiting: Waiting[] = [];

  constructor(private readonly script: string) {}

  ask(request: string): Promise<string> {
    const child = (this.child ??= this.start());
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => this.close(new Error('PowerShell did not answer')),
        TIMEOUT_MS,
      );
      this.waiting.push({
        resolve: (line) => {
          clearTimeout(timer);
          resolve(line);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      child.stdin.write(`${request}\n`);
    });
  }

  close(reason = new Error('Closed')): void {
    const child = this.child;
    this.child = undefined;
    this.waiting.splice(0).forEach((request) => request.reject(reason));
    child?.kill();
  }

  private start(): ChildProcessWithoutNullStreams {
    const child = spawn(program(), ARGS, { env: environment(this.script), windowsHide: true });
    const stopped = (error: Error) => {
      if (this.child === child) this.close(error);
    };
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (this.child === child) this.waiting.shift()?.resolve(line);
    });
    child.on('error', stopped);
    child.on('exit', () => stopped(new Error('PowerShell stopped')));
    // A failed write shows up as the exit above.
    child.stdin.on('error', () => {});
    child.stderr.resume();
    return child;
  }
}
