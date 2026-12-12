import type { DataKind, KindFilter } from './types';

const EXTENSIONS: Record<Exclude<DataKind, 'folder' | 'unknown'>, string> = {
  image: 'jpg jpeg png gif webp bmp svg avif heic heif tif tiff',
  video: 'mp4 mov m4v webm mkv avi',
  audio: 'mp3 wav m4a flac ogg opus aac',
  pdf: 'pdf',
  document: 'doc docx odt rtf',
  spreadsheet: 'xls xlsx ods',
  presentation: 'ppt pptx odp',
  text: 'txt md json xml csv yaml yml toml ini log js mjs cjs ts tsx jsx py java c h cpp hpp cs rs go rb php sh sql html css',
  archive: 'zip 7z rar tar gz bz2 xz zst',
};

const KIND_BY_EXTENSION = new Map<string, DataKind>(
  Object.entries(EXTENSIONS).flatMap(([kind, list]) =>
    list.split(' ').map((ext) => [ext, kind as DataKind] as const),
  ),
);

const KINDS_BY_FILTER: Record<Exclude<KindFilter, 'All files'>, DataKind[]> = {
  Images: ['image'],
  Videos: ['video'],
  PDF: ['pdf'],
  Documents: ['document', 'spreadsheet', 'presentation'],
  Text: ['text'],
  Audio: ['audio'],
  Folders: ['folder'],
  Archives: ['archive'],
  Other: ['unknown'],
};

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase();
}

export function kindOfExtension(ext: string): DataKind {
  return KIND_BY_EXTENSION.get(ext.toLowerCase()) ?? 'unknown';
}

export function matchesKind(kind: DataKind, filter: KindFilter): boolean {
  return filter === 'All files' || KINDS_BY_FILTER[filter].includes(kind);
}
