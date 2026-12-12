import { formatDate, formatSize, type DataItem } from '@sorta/core';
import type { Folder } from '../../../shared/api';
import logo from '../design/assets/logo.png';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { Preview } from './Preview';

interface SourceProps {
  folders: Folder[];
  folderId: string | null;
  onSelect: (folderId: string | null) => void;
  onAdd: () => void;
  onClose: () => void;
}

export function SourceDialog({ folders, folderId, onSelect, onAdd, onClose }: SourceProps) {
  const row = (id: string | null, name: string, title?: string) => (
    <button key={id ?? 'all'} className="sourcebtn" title={title} onClick={() => onSelect(id)}>
      <Icon name="folder" />
      <span>{name}</span>
      <span className="chev">{folderId === id ? '✓' : '›'}</span>
    </button>
  );
  return (
    <Modal heading="Choose folder" onClose={onClose}>
      <p>Sorta only looks inside the folders you add.</p>
      {row(null, 'All folders')}
      {folders.map((folder) =>
        row(
          folder.id,
          folder.available ? folder.name : `${folder.name} (unavailable)`,
          folder.path,
        ),
      )}
      <button className="primary" onClick={onAdd}>
        Add folder
      </button>
    </Modal>
  );
}

interface PreviewProps {
  item: DataItem;
  source: string;
  onClose: () => void;
}

export function PreviewDialog({ item, source, onClose }: PreviewProps) {
  return (
    <Modal heading={item.name} onClose={onClose}>
      <Preview item={item} detail />
      <p>
        {item.ext.toUpperCase() || 'FILE'} · {formatSize(item.size)} · {formatDate(item.modifiedMs)}
        <br />
        Source: {source}
        <br />
        {item.relativePath}
      </p>
    </Modal>
  );
}

interface ConfirmProps {
  count: number;
  bytes: number;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({ count, bytes, onConfirm, onClose }: ConfirmProps) {
  return (
    <Modal heading="Move to Trash?" onClose={onClose}>
      <p>
        {count} files ({formatSize(bytes)}) will be moved to your system Trash. You can restore them
        from there.
      </p>
      <button className="primary" onClick={onConfirm}>
        Move to Trash
      </button>
      <button className="linkbtn" onClick={onClose}>
        Cancel
      </button>
    </Modal>
  );
}

export function AboutDialog({ onReset, onClose }: { onReset: () => void; onClose: () => void }) {
  return (
    <Modal heading="About Sorta" onClose={onClose}>
      <p>
        <img className="sorta-avatar" src={logo} alt="Sorta transparent glass logo" />
        <strong>Sorta</strong> · Meadow Liquid Glass
        <br />
        Your files are processed on this device and never uploaded.
      </p>
      <button className="primary" onClick={onReset}>
        Reset session
      </button>
    </Modal>
  );
}
