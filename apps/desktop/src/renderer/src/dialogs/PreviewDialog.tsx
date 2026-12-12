import { formatDate, formatSize, type DataItem } from '@sorta/core';
import { useState } from 'react';
import { Secondary } from '../components/Buttons';
import { Modal } from '../components/Modal';
import { Preview } from '../components/Preview';
import { useZoom } from '../hooks/useZoom';
import { typeLabel } from '../lib/labels';
import { ZoomTools } from './ZoomTools';

interface Props {
  item: DataItem;
  source: string;
  onShowInFolder: () => void;
  onOpenWith: () => void;
  onClose: () => void;
}

export function PreviewDialog({ item, source, ...actions }: Props) {
  const zoom = useZoom();
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [resolution, setResolution] = useState('—');
  const details = [
    ['Type', typeLabel(item)],
    ['Size', formatSize(item.size)],
    ['Modified', formatDate(item.modifiedMs)],
    ['Source', source],
    ['Resolution', resolution],
  ];

  return (
    <Modal heading={item.name} className="preview-modal" onClose={actions.onClose}>
      <div className="preview-layout">
        <div className="preview-workspace">
          <Preview
            item={item}
            detail
            frame={zoom.frame}
            page={page}
            zoom={zoom.zoom}
            onPages={setPages}
            onResolution={setResolution}
          />
          <div className="preview-tools">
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
          <h4>File details</h4>
          {details.map(([label, value]) => (
            <div key={label} className="meta-row">
              <span>{label}</span>
              <b>{value}</b>
            </div>
          ))}
          <p className="demo-label">{item.relativePath}</p>
          <Secondary onClick={actions.onShowInFolder}>Show in folder</Secondary>
          <Secondary onClick={actions.onOpenWith}>Open with another app</Secondary>
        </aside>
      </div>
    </Modal>
  );
}
