import { join, parse, sep, toNamespacedPath } from 'node:path';
import { LineService } from './powershell';

// Windows hides files with an attribute, which Node cannot read.
const LISTER = `
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding $false
$in = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$out = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$out.AutoFlush = $true
while ($null -ne ($directory = $in.ReadLine())) {
  try {
    $names = foreach ($entry in (New-Object System.IO.DirectoryInfo $directory).EnumerateFileSystemInfos()) {
      if ($entry.Attributes -band [System.IO.FileAttributes]::Hidden) { $entry.Name }
    }
    $out.WriteLine('+' + ($names -join '|'))
  } catch {
    $out.WriteLine('-' + $_.Exception.GetBaseException().GetType().Name)
  }
}
`;

const ERROR_CODES: Record<string, string> = {
  DirectoryNotFoundException: 'ENOENT',
  UnauthorizedAccessException: 'EPERM',
};

const NONE: ReadonlySet<string> = new Set();
let lister: LineService | undefined;

/**
 * Names in a directory that Windows marks as hidden. Always empty elsewhere,
 * where the name itself says so.
 */
export async function hiddenNames(directory: string): Promise<ReadonlySet<string>> {
  if (process.platform !== 'win32') return NONE;
  lister ??= new LineService(LISTER);
  const answer = await lister.ask(toNamespacedPath(directory));
  // "|" cannot appear in a Windows file name.
  if (answer.startsWith('+')) return new Set(answer.slice(1).split('|'));
  throw Object.assign(new Error(`Cannot list ${directory}`), {
    code: ERROR_CODES[answer.slice(1)] ?? 'EIO',
  });
}

/** True if the folder, or one it sits in, is marked as hidden. */
export async function isInHiddenFolder(path: string): Promise<boolean> {
  let parent = parse(path).root;
  for (const part of path.slice(parent.length).split(sep).filter(Boolean)) {
    // A parent that may not be listed cannot say.
    const hidden = await hiddenNames(parent).catch(() => NONE);
    if (hidden.has(part)) return true;
    parent = join(parent, part);
  }
  return false;
}

export function closeHiddenLister(): void {
  lister?.close();
  lister = undefined;
}
