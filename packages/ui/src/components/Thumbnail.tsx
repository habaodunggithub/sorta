import type { DataItem } from '@sorta/core';
import { Icon } from './Icon';

interface Props {
  item: DataItem;
  alt?: string;
  /** Class of the box shown when there is no picture. */
  fallback: 'filemini' | 'thumbfallback';
  lazy?: boolean;
}

/** A small picture of a file, in lists and groups. */
export function Thumbnail({ item, alt = '', fallback, lazy }: Props) {
  const { device } = window.sorta;
  const loading = lazy ? 'lazy' : undefined;
  if (item.kind === 'image' || (item.kind === 'video' && device)) {
    // A phone makes small copies; the desktop's picture is the file itself.
    const src = device ? device.thumbUrl(item.id) : window.sorta.fileUrl(item.id);
    return <img src={src} alt={alt} draggable={false} loading={loading} decoding="async" />;
  }
  if (item.kind === 'video') {
    return <video src={`${window.sorta.fileUrl(item.id)}#t=0.1`} preload="metadata" muted />;
  }
  return (
    <span className={fallback}>
      <Icon name={item.kind === 'folder' ? 'folder' : 'file'} />
    </span>
  );
}
