import type { DataItem } from '@sorta/core';
import { useEffect, useState, type HTMLAttributes, type ReactNode } from 'react';
import { isContainer, typeLabel } from '../lib/labels';
import { ContainerPreview } from './ContainerPreview';
import { Icon } from './Icon';
import { PdfPage } from './PdfPage';
import { VideoPreview } from './VideoPreview';

/** Larger PDFs are not loaded into memory for a preview. */
const PDF_LIMIT = 150 * 1024 * 1024;

export interface PreviewProps {
  item: DataItem;
  /** In a dialog: media can be played and pages turned. */
  detail?: boolean;
  /** Opens the detail view; also browses a folder or ZIP. */
  onExpand?: () => void;
  /** On a folder's card: shows its contents in its place. */
  onUnpack?: () => void;
  /** For zoom and pan in a dialog. */
  frame?: HTMLAttributes<HTMLDivElement>;
  page?: number;
  /** Magnification of a PDF page; other media are zoomed by `frame`. */
  zoom?: number;
  onPages?: (pages: number) => void;
  onResolution?: (resolution: string) => void;
}

export function Preview(props: PreviewProps) {
  const { item, onExpand } = props;
  const [broken, setBroken] = useState(false);
  if (isContainer(item)) {
    return <ContainerPreview item={item} onBrowse={() => onExpand?.()} onUnpack={props.onUnpack} />;
  }

  const tag = <span className="filetag">{typeLabel(item)}</span>;
  const expand = onExpand && !props.detail && (
    <button
      className="iconbtn expand"
      aria-label="Open preview"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onExpand}
    >
      <Icon name="expand" />
    </button>
  );

  if (broken) {
    return (
      <div className="preview" {...props.frame}>
        <div style={{ textAlign: 'center', padding: 35 }}>
          <Icon name="file" />
          <h3>Preview unavailable</h3>
          <p>This format may require another application.</p>
          {onExpand && !props.detail && (
            <button
              className="secondary"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onExpand}
            >
              View details
            </button>
          )}
        </div>
        {tag}
      </div>
    );
  }

  // A video keeps its controls outside the frame, so it brings its own.
  if (item.kind === 'video') {
    return (
      <VideoPreview
        url={window.sorta.fileUrl(item.id)}
        poster={window.sorta.device?.cardUrl(item.id)}
        frame={props.frame}
        onError={() => setBroken(true)}
        onResolution={props.onResolution}
      >
        {tag}
        {expand}
      </VideoPreview>
    );
  }

  return (
    <div className="preview" {...props.frame}>
      <Content {...props} onError={() => setBroken(true)} />
      {tag}
      {expand}
    </div>
  );
}

function Block({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div style={{ textAlign: 'center', color: 'var(--muted)' }}>
      <Icon name="folder" />
      <h3>{title}</h3>
      {children}
    </div>
  );
}

function Content({ item, detail, onError, ...rest }: PreviewProps & { onError: () => void }) {
  const url = window.sorta.fileUrl(item.id);
  switch (item.kind) {
    case 'image':
      return (
        <img
          src={(!detail && window.sorta.device?.cardUrl(item.id)) || url}
          alt={item.name}
          draggable={false}
          onError={onError}
          onLoad={(e) =>
            rest.onResolution?.(
              `${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight}`,
            )
          }
        />
      );
    case 'audio':
      return (
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 42 }}>♫</div>
          <h3>{item.name}</h3>
          <p>Audio preview</p>
          {detail && <audio src={url} controls onError={onError} />}
        </div>
      );
    case 'pdf':
      return <Pdf item={item} detail={detail} {...rest} />;
    case 'text':
      return <Text item={item} />;
    case 'document':
    case 'spreadsheet':
    case 'presentation':
      return <DocumentPage item={item} />;
    case 'archive':
      return (
        <Block title="Archive">
          <small>{typeLabel(item)} · contents cannot be listed</small>
        </Block>
      );
    default:
      return (
        <Block title="File">
          <small>{typeLabel(item)}</small>
        </Block>
      );
  }
}

function useText(id: string) {
  const [text, setText] = useState('');
  useEffect(() => {
    let live = true;
    void window.sorta.readText(id).then((value) => live && setText(value));
    return () => {
      live = false;
    };
  }, [id]);
  return text;
}

function Text({ item }: { item: DataItem }) {
  return <div className="txtpreview">{useText(item.id)}</div>;
}

/** The design's document page, with the real text where it can be extracted. */
function DocumentPage({ item }: { item: DataItem }) {
  const text = useText(item.id);
  return (
    <div className="docpreview">
      <div className="doclogo">{typeLabel(item)} / DOCUMENT</div>
      <h3>{item.name.replace(/\.[^.]+$/, '')}</h3>
      {text ? (
        <p style={{ whiteSpace: 'pre-line' }}>{text.slice(0, 600)}</p>
      ) : (
        [100, 87, 96, 65, 91, 77].map((width) => (
          <div key={width} className="docline" style={{ width: `${width}%` }} />
        ))
      )}
    </div>
  );
}

/** A PDF page, or the plain document page when it cannot be drawn. */
function Pdf({ item, detail, page = 1, zoom = 1, onPages }: PreviewProps) {
  const [failed, setFailed] = useState(false);
  if (failed || item.size > PDF_LIMIT) return <DocumentPage item={item} />;
  return (
    <PdfPage
      url={window.sorta.fileUrl(item.id)}
      page={page}
      zoom={detail ? zoom : undefined}
      onPages={onPages}
      onError={() => setFailed(true)}
    />
  );
}
