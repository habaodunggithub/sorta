import { formatSize, type DataItem } from '@sorta/core';
import { useState } from 'react';
import { isContainer, typeLabel } from '../lib/labels';
import { Icon } from './Icon';
import { PdfPage } from './PdfPage';
import { DocumentPage, Text } from './Preview';

/** Larger PDFs are not drawn ahead of time. */
const PDF_LIMIT = 30 * 1024 * 1024;

function Picture({ item }: { item: DataItem }) {
  const [broken, setBroken] = useState(false);
  const url = window.sorta.fileUrl(item.id);
  const fail = () => setBroken(true);

  if (!broken && !isContainer(item)) {
    switch (item.kind) {
      case 'image':
        return <img src={url} alt="" draggable={false} onError={fail} />;
      case 'video':
        return <video src={`${url}#t=0.1`} preload="metadata" muted onError={fail} />;
      case 'pdf':
        if (item.size > PDF_LIMIT) break;
        return <PdfPage url={url} page={1} onError={fail} />;
      case 'text':
        return <Text item={item} />;
      case 'document':
      case 'spreadsheet':
      case 'presentation':
        return <DocumentPage item={item} />;
    }
  }
  const icon =
    item.kind === 'folder' ? 'folder' : item.kind === 'audio' ? 'audio' : ('file' as const);
  return (
    <div className="nextplain">
      <Icon name={item.ext === 'zip' ? 'archive' : icon} />
      <span>{typeLabel(item)}</span>
    </div>
  );
}

/**
 * The file that comes next, waiting under the top card. It is only painted while
 * the top card moves away; its classes are its own so that nothing else measures it.
 */
export function NextCard({ item }: { item: DataItem }) {
  return (
    <div className="nextcard" aria-hidden="true">
      <div className="nextmedia">
        <Picture item={item} />
      </div>
      <div className="nextinfo">
        <strong>{item.name}</strong>
        <small>{formatSize(item.size)}</small>
      </div>
    </div>
  );
}
