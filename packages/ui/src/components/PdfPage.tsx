import { useEffect, useRef, useState } from 'react';
import { openPdf, renderPage } from '../lib/pdf';

type PdfDocument = Awaited<ReturnType<typeof openPdf>>;

/** Width of the design's document page in the detail view at 100%. */
const pageWidth = (frame: Element) => Math.min(frame.clientWidth * 0.8, 620);

interface Props {
  url: string;
  page: number;
  /** Set in the detail view, where the page can be enlarged and dragged around. */
  zoom?: number;
  onPages?: (pages: number) => void;
  onError: () => void;
}

/** One PDF page, drawn again at every zoom level so that text stays sharp. */
export function PdfPage({ url, page, zoom, onPages, onError }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number }>(null);
  const [pdf, setPdf] = useState<PdfDocument>();

  useEffect(() => {
    const abort = new AbortController();
    let opened: PdfDocument | undefined;
    openPdf(url, abort.signal).then(
      (value) => {
        opened = value;
        if (abort.signal.aborted) void value.loadingTask.destroy();
        else setPdf(value);
      },
      () => !abort.signal.aborted && onError(),
    );
    return () => {
      abort.abort();
      void opened?.loadingTask.destroy();
    };
    // `onError` only reports.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  useEffect(() => {
    if (!pdf) return;
    onPages?.(pdf.numPages);
    let live = true;
    const target = host.current!;
    const canvas = document.createElement('canvas');
    const width =
      zoom === undefined
        ? target.clientWidth || 360
        : pageWidth(target.closest('.preview') ?? target) * zoom;
    renderPage(pdf, page, canvas, width).then(
      () => {
        if (!live) return;
        if (zoom !== undefined) canvas.style.width = `${width}px`;
        // Swapped only when ready, so the old page stays up while this one is drawn.
        target.replaceChildren(canvas);
      },
      () => live && onError(),
    );
    return () => {
      live = false;
    };
    // The callbacks only report.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf, page, zoom]);

  useEffect(() => {
    host.current!.scrollTo(0, 0);
  }, [page]);

  const release = () => (drag.current = null);
  const panning =
    zoom === undefined
      ? {}
      : {
          onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
            // The page scrolls here; the frame around it must not start its own pan.
            e.stopPropagation();
            if (e.button !== 0) return;
            const element = e.currentTarget;
            // Leave the scroll bars to the browser.
            const box = element.getBoundingClientRect();
            if (e.clientX - box.left > element.clientWidth) return;
            if (e.clientY - box.top > element.clientHeight) return;
            element.setPointerCapture(e.pointerId);
            drag.current = {
              x: e.clientX + element.scrollLeft,
              y: e.clientY + element.scrollTop,
            };
          },
          onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
            if (!drag.current) return;
            e.currentTarget.scrollLeft = drag.current.x - e.clientX;
            e.currentTarget.scrollTop = drag.current.y - e.clientY;
          },
          onPointerUp: release,
          onPointerCancel: release,
        };

  return <div ref={host} className="docpreview pdfpage" {...panning} />;
}
