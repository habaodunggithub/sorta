import { formatSize, type DataItem } from '@sorta/core';
import { useEffect, useRef, useState } from 'react';
import { openPdf, renderPage } from '../lib/pdf';
import { Icon } from './Icon';

/** Larger PDFs are not loaded into memory for a preview. */
const PDF_LIMIT = 150 * 1024 * 1024;
const PDF_DETAIL_PAGES = 20;

interface Props {
  item: DataItem;
  detail?: boolean;
  onExpand?: () => void;
}

export function Preview({ item, detail = false, onExpand }: Props) {
  return (
    <div className="preview">
      <Content item={item} detail={detail} />
      <span className="filetag">{item.ext.toUpperCase() || 'FILE'}</span>
      {onExpand && (
        <button
          className="iconbtn expand"
          aria-label="Open preview"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onExpand}
        >
          <Icon name="expand" />
        </button>
      )}
    </div>
  );
}

function Content({ item, detail }: { item: DataItem; detail: boolean }) {
  const [broken, setBroken] = useState(false);
  const url = window.sorta.fileUrl(item.id);
  if (broken) return <Placeholder item={item} title="No preview" />;

  switch (item.kind) {
    case 'image':
      return <img src={url} alt={item.name} draggable={false} onError={() => setBroken(true)} />;
    case 'video':
      return <Video url={url} detail={detail} onError={() => setBroken(true)} />;
    case 'audio':
      return detail ? <audio src={url} controls /> : <Placeholder item={item} title="Audio" />;
    case 'pdf':
      return item.size > PDF_LIMIT ? (
        <DocumentPage item={item} />
      ) : (
        <Pdf item={item} url={url} detail={detail} />
      );
    case 'text':
      return <Text item={item} />;
    case 'document':
    case 'spreadsheet':
    case 'presentation':
      return <DocumentPage item={item} />;
    case 'archive':
      return <Placeholder item={item} title="Archive" />;
    default:
      return <Placeholder item={item} title="File" />;
  }
}

function Placeholder({ item, title }: { item: DataItem; title: string }) {
  return (
    <div style={{ textAlign: 'center', color: 'var(--muted)' }}>
      <Icon name="folder" />
      <h3>{title}</h3>
      <small>
        {item.ext.toUpperCase() || 'FILE'} · {formatSize(item.size)}
      </small>
    </div>
  );
}

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function Video({ url, detail, onError }: { url: string; detail: boolean; onError: () => void }) {
  const [duration, setDuration] = useState<number>();
  if (detail) return <video src={url} controls onError={onError} />;
  return (
    <>
      <video
        src={`${url}#t=0.1`}
        preload="metadata"
        muted
        onError={onError}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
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
      <div className="doclogo">{item.ext.toUpperCase()} / DOCUMENT</div>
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

function Pdf({ item, url, detail }: { item: DataItem; url: string; detail: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    const target = host.current!;
    let close: (() => void) | undefined;
    void (async () => {
      const pdf = await openPdf(url, abort.signal);
      close = () => void pdf.loadingTask.destroy();
      const pages = detail ? Math.min(pdf.numPages, PDF_DETAIL_PAGES) : 1;
      for (let page = 1; page <= pages && !abort.signal.aborted; page++) {
        const canvas = document.createElement('canvas');
        await renderPage(pdf, page, canvas, target.clientWidth || 360);
        if (!abort.signal.aborted) target.append(canvas);
      }
    })().catch(() => !abort.signal.aborted && setFailed(true));
    return () => {
      abort.abort();
      target.replaceChildren();
      close?.();
    };
  }, [url, detail]);

  if (failed) return <DocumentPage item={item} />;
  return <div ref={host} className={detail ? 'pdfpages' : 'docpreview pdfpage'} />;
}
