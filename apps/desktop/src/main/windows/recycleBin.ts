/*
 * Windows does not always keep what is "moved to the Recycle Bin": on a USB stick
 * or a network drive, with the bin switched off, or with more than it can hold,
 * the file is deleted for good. Sorta asks first and only moves what will stay.
 */
import { execFile } from 'node:child_process';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join, parse, sep } from 'node:path';
import type { ItemRecord } from '../db';
import { statIfPresent } from '../fs';
import type { TrashBatch, TrashRules } from '../trash';
import { powershell, systemProgram } from './powershell';

/** The shell cannot move longer paths. */
export const MAX_PATH = 260;

const DRIVE_ROOT = /^[a-z]:\\$/i;
/** Names Win32 reads as something else: a device, or the name without its last dot. */
const MISREAD = /[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

export interface Volume {
  /** Device number of the drive's root, to notice a volume mounted below it. */
  dev: string;
  /** Only fixed disks have a Recycle Bin. */
  fixed: boolean;
  /** Switched off by the user or by policy. */
  off: boolean;
  /** Bytes the Recycle Bin of this drive may hold. */
  capacity: number;
}

const DRIVE = `
$ErrorActionPreference = 'Stop'
$drive = New-Object System.IO.DriveInfo $env:SORTA_DRIVE
$info = @{ fixed = $drive.DriveType -eq 'Fixed'; off = $false; total = 0; limitMB = $null; percent = $null }
if ($info.fixed) {
  $info.total = $drive.TotalSize
  $guid = [regex]::Match((& "$env:SystemRoot\\System32\\mountvol.exe" $env:SORTA_DRIVE /L) -join '', '\\{[0-9a-fA-F-]+\\}').Value
  if (-not $guid) { throw 'No volume name' }
  $explorer = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\BitBucket'
  $bin = Get-ItemProperty "HKCU:\\$explorer\\Volume\\$guid" -ErrorAction SilentlyContinue
  $every = Get-ItemProperty "HKCU:\\$explorer" -ErrorAction SilentlyContinue
  $info.off = $bin.NukeOnDelete -eq 1 -or $every.NukeOnDelete -eq 1
  $info.limitMB = $bin.MaxCapacity
  foreach ($hive in 'HKCU', 'HKLM') {
    $policy = Get-ItemProperty "\${hive}:\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer" -ErrorAction SilentlyContinue
    if ($policy.NoRecycleFiles -eq 1) { $info.off = $true }
    if ($null -ne $policy.RecycleBinSize) { $info.percent = $policy.RecycleBinSize }
  }
}
ConvertTo-Json -Compress -InputObject $info
`;

interface DriveAnswer {
  fixed: boolean;
  off: boolean;
  total: number;
  /** Null until Windows has used the bin of this drive. */
  limitMB: number | null;
  percent: number | null;
}

/** The lower of what is set for the drive; a cautious default when nothing is. */
export function capacityOf({ total, limitMB, percent }: DriveAnswer): number {
  // Unset, Windows allows more than this.
  const set = limitMB === null ? total * 0.05 : limitMB * 1024 * 1024;
  return percent === null ? set : Math.min(set, (total * percent) / 100);
}

export async function volumeOf(root: string): Promise<Volume> {
  const answer = JSON.parse(await powershell(DRIVE, { SORTA_DRIVE: root })) as DriveAnswer;
  return {
    dev: String((await lstat(root, { bigint: true })).dev),
    fixed: answer.fixed,
    off: answer.off,
    capacity: capacityOf(answer),
  };
}

let user: Promise<string> | undefined;

function userId(): Promise<string> {
  return (user ??= new Promise((resolve, reject) =>
    execFile(systemProgram('whoami.exe'), ['/user', '/fo', 'csv', '/nh'], (error, stdout) => {
      const id = stdout.match(/S-1-[\d-]+/)?.[0];
      if (id) resolve(id);
      else reject(error ?? new Error('No user id'));
    }),
  ));
}

/** Where this user's Recycle Bin keeps the files of a drive. */
export const binOf = async (root: string): Promise<string> =>
  join(root, '$Recycle.Bin', await userId());

/** The original path written in a `$I…` record of the Recycle Bin. */
export function recordedPath(record: Buffer): string | null {
  if (record.length < 28) return null;
  const version = record.readBigUInt64LE(0);
  if (version === 2n) {
    const end = 28 + record.readUInt32LE(24) * 2;
    return record.toString('utf16le', 28, end).split('\0')[0]!;
  }
  return version === 1n ? record.toString('utf16le', 24, 544).split('\0')[0]! : null;
}

/** Why the shell could move something else than this, or nothing at all. */
export function pathProblem(path: string): string | null {
  const { root } = parse(path);
  if (!DRIVE_ROOT.test(root)) return 'Network locations have no Recycle Bin. Not moved.';
  if (path.length >= MAX_PATH) return 'Its path is too long for the Recycle Bin. Not moved.';
  const misread = path
    .slice(root.length)
    .split(sep)
    .some((part) => MISREAD.test(part));
  return misread ? 'Windows cannot safely move a file with this name. Not moved.' : null;
}

const recordsIn = (bin: string): Promise<string[]> =>
  readdir(bin).then(
    (names) => names.filter((name) => name.startsWith('$I')),
    (error: NodeJS.ErrnoException) => {
      // Nothing was ever deleted on this drive.
      if (error.code === 'ENOENT') return [];
      throw error;
    },
  );

export function recycleBinRules(look = volumeOf, find = binOf): TrashRules {
  return (): TrashBatch => {
    const volumes = new Map<string, Promise<Volume>>();
    const read = new Map<string, Set<string>>();
    /** Original path to record name, for what arrived in this batch. */
    const arrivals = new Map<string, string>();
    const held = new Map<string, number>();
    /** Folders already accepted: what is inside leaves with them. */
    const leaving: string[] = [];

    return {
      unavailable:
        'Windows could not move it to the Recycle Bin. It may be open elsewhere. Not deleted.',

      async refusal(item: ItemRecord) {
        const problem = pathProblem(item.path);
        if (problem) return problem;
        // Its room is counted with the folder, which may still turn out not to move.
        if (leaving.some((folder) => item.path.startsWith(folder + sep))) return null;
        const root = parse(item.path).root.toUpperCase();
        let volume = volumes.get(root);
        if (!volume) volumes.set(root, (volume = look(root)));
        const { dev, fixed, off, capacity } = await volume;
        if (dev !== item.dev) return 'On a drive attached inside another. Not moved.';
        if (!fixed) return 'This drive has no Recycle Bin. Not moved.';
        if (off) return 'The Recycle Bin is switched off for this drive. Not moved.';
        if (item.size > capacity) return 'Too large for the Recycle Bin. Not moved.';
        // More than the bin holds would push the first ones out of it for good.
        const total = (held.get(root) ?? 0) + item.size;
        if (total > capacity) return 'The Recycle Bin cannot hold this with the rest. Not moved.';
        // Noted before the first move, to recognise what arrives.
        if (!read.has(root)) read.set(root, new Set(await recordsIn(await find(root))));
        held.set(root, total);
        if (item.tree !== null) leaving.push(item.path);
        return null;
      },

      async arrived(path: string) {
        const root = parse(path).root.toUpperCase();
        const known = read.get(root);
        if (!known) return false;
        const bin = await find(root);
        for (const name of await recordsIn(bin)) {
          if (known.has(name)) continue;
          // Another program may take its own record away while we look.
          const record = await readFile(join(bin, name)).catch(() => null);
          const original = record && recordedPath(record);
          if (!original) continue;
          known.add(name);
          arrivals.set(original.toLowerCase(), name);
        }
        const record = arrivals.get(path.toLowerCase());
        // The content sits beside its record, as `$R…`.
        return !!record && !!(await statIfPresent(join(bin, `$R${record.slice(2)}`)));
      },
    };
  };
}
