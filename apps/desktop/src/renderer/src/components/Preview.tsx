import type { DataItem } from '@sorta/core';
import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { isContainer, typeLabel } from '../lib/labels';
import { openPdf, renderPage } from '../lib/pdf';
import { ContainerPreview } from './ContainerPreview';
import { Icon } from './Icon';

/** Larger PDFs are not loaded into memory for a preview. */
const PDF_LIMIT = 150 * 1024 * 1024;

export interface PreviewProps {
  item: DataItem;
  /** In a dialog: media can be played and pages turned. */
  detail?: boolean;
  /** Opens the detail view; also browses a folder or ZIP. */
  onExpand?: () => void;
  /** For zoom and pan in a dialog. */
  frame?: HTMLAttributes<HTMLDivElement>;
  page?: number;
  onPages?: (pages: number) => void;
  onResolution?: (resolution: string) => void;
}

export function Preview(props: PreviewProps) {
  const { item, onExpand } = props;
  const [broken, setBroken] = useState(false);
  if (isContainer(item)) return <ContainerPreview item={item} onBrowse={() => onExpand?.()} />;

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
          src={url}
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
    case 'video':
      return <Video url={url} detail={detail} onError={onError} onResolution={rest.onResolution} />;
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
      return item.size > PDF_LIMIT ? (
        <DocumentPage item={item} />
      ) : (
        <Pdf item={item} url={url} page={rest.page ?? 1} onPages={rest.onPages} />
      );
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

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

interface VideoProps {
  url: string;
  detail?: boolean;
  onError: () => void;
  onResolution?: (resolution: string) => void;
}

function Video({ url, detail, onError, onResolution }: VideoProps) {
  const [duration, setDuration] = useState<number>();
  const loaded = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    setDuration(video.duration);
    onResolution?.(`${video.videoWidth} × ${video.videoHeight}`);
  };
  if (detail) return <video src={url} controls onError={onError} onLoadedMetadata={loaded} />;
  return (
    <>
      <video
        src={`${url}#t=0.1`}
        preload="metadata"
        muted
        onError={onError}
        onLoadedMetadata={loaded}
      />
      <span className="play">▶</span>
      {duration !== undefined && Number.isFinite(duration) && (
        <span className="duration">{clock(duration)}</span>
      )}
    </>
  );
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

interface PdfProps {
  item: DataItem;
  url: string;
  page: number;
  onPages?: (pages: number) => void;
}

type PdfDocument = Awaited<ReturnType<typeof openPdf>>;

function Pdf({ item, url, page, onPages }: PdfProps) {
  const host = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PdfDocument>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    let opened: PdfDocument | undefined;
    openPdf(url, abort.signal).then(
      (value) => {
        opened = value;
        if (abort.signal.aborted) void value.loadingTask.destroy();
        else setPdf(value);
      },
      () => !abort.signal.aborted && setFailed(true),
    );
    return () => {
      abort.abort();
      void opened?.loadingTask.destroy();
    };
  }, [url]);

  useEffect(() => {
    if (!pdf) return;
    onPages?.(pdf.numPages);
    let live = true;
    const target = host.current!;
    const canvas = document.createElement('canvas');
    renderPage(pdf, page, canvas, target.clientWidth || 360).then(
      () => live && target.replaceChildren(canvas),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
    // `onPages` only reports the count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf, page]);

  if (failed) return <DocumentPage item={item} />;
  return <div ref={host} className="docpreview pdfpage" />;
}
