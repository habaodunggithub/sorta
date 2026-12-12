export type DataKind =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'text'
  | 'archive'
  | 'folder'
  | 'unknown';

/** Options of the "File type" menu, spelled as in the design. */
export const KIND_FILTERS = [
  'All files',
  'Images',
  'Videos',
  'PDF',
  'Documents',
  'Text',
  'Audio',
  'Folders',
  'Archives',
  'Other',
] as const;
export type KindFilter = (typeof KIND_FILTERS)[number];

export type Decision = 'keep' | 'remove' | 'skip';

export interface DataItem {
  id: string;
  folderId: string;
  name: string;
  /** Lower case, without the dot. */
  ext: string;
  kind: DataKind;
  size: number;
  modifiedMs: number;
  /** Path below the added folder, "/" separated. A "/" means it sits in a subfolder. */
  relativePath: string;
}

export interface SimilarityGroup {
  id: string;
  type: 'exact' | 'near';
  memberIds: string[];
  suggestedKeepId: string;
}
