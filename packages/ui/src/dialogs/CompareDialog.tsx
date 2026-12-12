import { formatDate, formatSize, type DataItem } from '@sorta/core';
import { useState } from 'react';
import { Modal } from '../components/Modal';
import { Preview } from '../components/Preview';
import { useZoom } from '../hooks/useZoom';
import { ZoomTools } from './ZoomTools';

interface Props {
  items: DataItem[];
  selection: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onClose: () => void;
}

export function CompareDialog({ items, selection, onToggle, onClose }: Props) {
  const zoom = useZoom();
  const [resolutions, setResolutions] = useState<Record<string, string>>({});
  return (
    <Modal heading="Compare files" className="preview-modal" onClose={onClose}>
      <div className="compare-grid">
        {items.map((item) => (
          <div key={item.id}>
            <Preview
              item={item}
              detail
              frame={zoom.frame}
              onResolution={(value) => setResolutions((all) => ({ ...all, [item.id]: value }))}
            />
            <p>
              <b>{item.name}</b>
              <br />
              {formatSize(item.size)} · {formatDate(item.modifiedMs)}
              {resolutions[item.id] && ` · ${resolutions[item.id]}`}
            </p>
            <button
              className="secondary"
              aria-pressed={selection.has(item.id)}
              onClick={() => onToggle(item.id)}
            >
              {selection.has(item.id) ? '✓ Selected to keep' : 'Select to keep'}
            </button>
          </div>
        ))}
      </div>
      <div className="preview-tools">
        <ZoomTools zoom={zoom} />
        <span>Linked zoom &amp; pan</span>
      </div>
    </Modal>
  );
}
