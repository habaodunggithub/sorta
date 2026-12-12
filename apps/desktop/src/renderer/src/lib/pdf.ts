import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Largest canvas side, to bound the memory one page can take. */
const MAX_SIDE = 4096;

const assets = (folder: string) => new URL(`./pdfjs/${folder}/`, document.baseURI).href;

export async function openPdf(url: string, signal: AbortSignal): Promise<pdfjs.PDFDocumentProxy> {
  const data = await (await fetch(url, { signal })).arrayBuffer();
  return pdfjs.getDocument({
    data,
    wasmUrl: assets('wasm'),
    cMapUrl: assets('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: assets('standard_fonts'),
    enableXfa: false,
  }).promise;
}

/** Draws a page to be shown `width` CSS pixels wide. */
export async function renderPage(
  document_: pdfjs.PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  width: number,
): Promise<void> {
  const page = await document_.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  // At least twice the shown size: text drawn at the exact size looks soft.
  const wanted = (width * Math.max(2, window.devicePixelRatio)) / base.width;
  const scale = Math.min(wanted, MAX_SIDE / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale });
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvas, viewport }).promise;
}
