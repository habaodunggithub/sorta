import { formatSize, type DataItem } from '@sorta/core';
import { useEffect, useState } from 'react';
import type { Listing } from '../../../shared/api';
import { plural, typeLabel } from '../lib/labels';
import { Icon } from './Icon';

interface Props {
  item: DataItem;
  onBrowse: () => void;
}

function useListing(id: string) {
  const [listing, setListing] = useState<Listing | null>();
  useEffect(() => {
    let live = true;
    void window.sorta.inspectItem(id).then((value) => live && setListing(value));
    return () => {
      live = false;
    };
  }, [id]);
  return listing;
}

/** What a folder or ZIP holds, in place of a preview. */
export function ContainerPreview({ item, onBrowse }: Props) {
  const listing = useListing(item.id);
  const folder = item.kind === 'folder';
  const entries = listing?.entries ?? [];
  const files = entries.filter((entry) => !entry.directory).length;
  const names = [...new Set(entries.map((entry) => entry.path.split('/')[0]!))].slice(0, 3);
  const isFolder = (name: string) => entries.some((entry) => entry.path.startsWith(`${name}/`));

  return (
    <div className="preview container-preview">
      <div className="container-emblem">
        <Icon name={folder ? 'folder' : 'archive'} />
      </div>
      <h3>{folder ? 'Folder' : 'ZIP archive'}</h3>
      <p>
        {`${listing === undefined ? 'Reading…' : plural(files, 'file')} · ${formatSize(item.size)}`}
      </p>
      {names.length > 0 ? (
        <div className="container-mini">
          {names.map((name) => (
            <div key={name}>
              <Icon name={isFolder(name) ? 'folder' : 'file'} />
              <span>{name}</span>
            </div>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        className="secondary"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onBrowse}
      >
        Browse contents <Icon name="chev" />
      </button>
      <span className="filetag">{typeLabel(item)}</span>
    </div>
  );
}
