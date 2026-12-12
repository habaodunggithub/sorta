import type { DataItem } from '@sorta/core';
import type { Folder } from '../api';
import { Primary, Secondary } from '../components/Buttons';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { plural } from '../lib/labels';

interface Props {
  folders: Folder[];
  items: DataItem[];
  folderId: string | null;
  onSelect: (folderId: string | null) => void;
  onSubfolders: (folderId: string, on: boolean) => void;
  onRescan: (folderId?: string) => void;
  onRemove: (folderId: string) => void;
  onAdd: () => void;
  onInspect: () => void;
  onClose: () => void;
}

export function SourcesDialog({ folders, items, folderId, onSelect, ...props }: Props) {
  const count = (id: string) =>
    items.filter((item) => item.folderId === id && item.kind !== 'folder').length;
  return (
    <Modal heading="Manage sources" className="wide-modal" onClose={props.onClose}>
      <p>Sorta only looks inside folders you add. Removing a source does not delete its files.</p>
      <button className="sourcebtn" onClick={() => onSelect(null)}>
        <Icon name="folder" /> All folders{' '}
        <span className="chev">{folderId === null ? '✓' : '›'}</span>
      </button>
      {folders.map((folder) => (
        <div key={folder.id} className="source-row">
          <button className="sourcebtn" title={folder.path} onClick={() => onSelect(folder.id)}>
            <Icon name="folder" />
            <div>
              <strong>{folder.name}</strong>
              <small>
                {folder.available ? plural(count(folder.id), 'file') : 'Access unavailable'}
                {folderId === folder.id && ' · Active'}
              </small>
            </div>
          </button>
          <label className="demo-label">
            <input
              type="checkbox"
              disabled={folder.fixedSubfolders}
              checked={folder.subfolders}
              onChange={(e) => props.onSubfolders(folder.id, e.target.checked)}
            />{' '}
            Subfolders
          </label>
          <button
            className="iconbtn"
            title={`Rescan ${folder.name}`}
            aria-label={`Rescan ${folder.name}`}
            onClick={() => props.onRescan(folder.id)}
          >
            <Icon name="undo" />
          </button>
          <button
            className="iconbtn"
            title={`Remove ${folder.name}`}
            aria-label={`Remove ${folder.name}`}
            onClick={() => props.onRemove(folder.id)}
          >
            <Icon name="x" />
          </button>
        </div>
      ))}
      {folders.length > 0 && (
        <div className="modal-actions">
          <Secondary onClick={() => props.onRescan()}>Rescan all folders</Secondary>
        </div>
      )}
      <Primary onClick={props.onAdd}>Add folder</Primary>
      <Secondary style={{ marginTop: 10 }} onClick={props.onInspect}>
        <Icon name="folder" /> Inspect local folder or ZIP
      </Secondary>
    </Modal>
  );
}
