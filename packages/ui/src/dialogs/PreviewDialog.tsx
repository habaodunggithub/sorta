import { folderContents, formatDate, formatSize, type DataItem } from '@sorta/core';
import { useMemo, useState } from 'react';
import { Secondary } from '../components/Buttons';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { Preview } from '../components/Preview';
import { Thumbnail } from '../components/Thumbnail';
import { useZoom } from '../hooks/useZoom';
import { plural, typeLabel } from '../lib/labels';
import { ZoomTools } from './ZoomTools';

/** Entries drawn at once; thumbnails of the desktop are the files themselves. */
const MAX_ENTRIES = 400;

interface Props {
  /** The item shown last; the ones before it are the folders it was opened from. */
  trail: DataItem[];
  /** Everything scanned, to list what is inside a folder. */
  items: DataItem[];
  sourceName: (item: DataItem) => string;
  onTrail: (trail: DataItem[]) => void;
  onShowInFolder: (item: DataItem) => void;
  onOpenWith: (item: DataItem) => void;
  onStructure: (item: DataItem) => void;
  onClose: () => void;
}

export function PreviewDialog({ trail, onClose, ...rest }: Props) {
  const item = trail.at(-1)!;
  return (
    <Modal heading={item.name} className="preview-modal" onClose={onClose}>
      {/* Keyed, so zoom and page start over for every item. */}
      <Detail key={item.id} trail={trail} {...rest} />
    </Modal>
  );
}

function Detail({ trail, items, sourceName, onTrail, ...actions }: Omit<Props, 'onClose'>) {
  const item = trail.at(-1)!;
  const parent = trail.at(-2);
  const folder = item.kind === 'folder';
  const contents = useMemo(
    () => (folder ? folderContents(item, items) : []),
    [folder, item, items],
  );
  const zoom = useZoom();
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [resolution, setResolution] = useState('—');

  const details = [
    ['Type', typeLabel(item)],
    ['Size', formatSize(item.size)],
    ['Modified', formatDate(item.modifiedMs)],
    ['Source', sourceName(item)],
  ];
  if (folder) {
    const folders = contents.filter((child) => child.kind === 'folder').length;
    details.push([
      'Contents',
      `${plural(contents.length - folders, 'file')}, ${plural(folders, 'folder')}`,
    ]);
  } else {
    details.push(['Resolution', resolution]);
  }

  return (
    <div className="preview-layout">
      <div className="preview-workspace">
        {folder ? (
          <FolderContents contents={contents} onOpen={(child) => onTrail([...trail, child])} />
        ) : (
          <Preview
            item={item}
            detail
            frame={zoom.frame}
            page={page}
            zoom={zoom.zoom}
            onPages={setPages}
            onResolution={setResolution}
          />
        )}
        <div className="preview-tools">
          {parent && (
            <Secondary title={`Back to ${parent.name}`} onClick={() => onTrail(trail.slice(0, -1))}>
              ‹ {parent.name}
            </Secondary>
          )}
          {item.kind === 'image' && resolution !== '—' && <ZoomTools zoom={zoom} />}
          {item.kind === 'pdf' && pages > 0 && (
            <>
              <Secondary onClick={() => setPage(Math.max(1, page - 1))}>‹ Page</Secondary>
              <span>
                {page} / {pages}
              </span>
              <Secondary onClick={() => setPage(Math.min(pages, page + 1))}>Page ›</Secondary>
              <ZoomTools zoom={zoom} />
            </>
          )}
        </div>
      </div>
      <aside className="preview-meta">
        <h4>{folder ? 'Folder details' : 'File details'}</h4>
        {details.map(([label, value]) => (
          <div key={label} className="meta-row">
            <span>{label}</span>
            <b>{value}</b>
          </div>
        ))}
        <p className="demo-label">{item.relativePath}</p>
        {/* A phone can neither point at a folder nor hand one to another app. */}
        {!(folder && window.sorta.device) && (
          <>
            <Secondary onClick={() => actions.onShowInFolder(item)}>Show in folder</Secondary>
            <Secondary onClick={() => actions.onOpenWith(item)}>Open with another app</Secondary>
          </>
        )}
        {folder && (
          <Secondary onClick={() => actions.onStructure(item)}>
            <Icon name="search" /> Browse structure
          </Secondary>
        )}
      </aside>
    </div>
  );
}

/** What is directly inside a folder; a file opens its preview, a folder its contents. */
function FolderContents({
  contents,
  onOpen,
}: {
  contents: DataItem[];
  onOpen: (child: DataItem) => void;
}) {
  if (!contents.length) {
    return (
      <div className="structure-panel folder-panel">
        <p className="structure-status">This folder is empty.</p>
      </div>
    );
  }
  return (
    <div className="structure-panel folder-panel" aria-label="Contents">
      <div className="folder-grid">
        {contents.slice(0, MAX_ENTRIES).map((child) => (
          <button
            key={child.id}
            className="similarcard folder-entry"
            title={child.name}
            onClick={() => onOpen(child)}
          >
            <Thumbnail item={child} alt="" fallback="thumbfallback" lazy />
            <span className="filetag">{typeLabel(child)}</span>
            <div className="siminfo">
              <strong>{child.name}</strong>
              <small>{formatSize(child.size)}</small>
            </div>
          </button>
        ))}
      </div>
      {contents.length > MAX_ENTRIES && (
        <p className="structure-status">
          Showing {MAX_ENTRIES} of {contents.length}. Browse structure to see the rest.
        </p>
      )}
    </div>
  );
}
