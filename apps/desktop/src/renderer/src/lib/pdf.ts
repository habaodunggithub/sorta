import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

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

export async function renderPage(
  document_: pdfjs.PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  width: number,
): Promise<void> {
  const page = await document_.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: (width * window.devicePixelRatio) / base.width });
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvas, viewport }).promise;
}
