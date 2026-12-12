import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { Readable } from 'node:stream';
import { protocol } from 'electron';
import { readableItem } from './content';
import type { ItemRecord, Store } from './db';
import { needsConversion } from './pictures';

export const SCHEME = 'sorta';
export const APP_ORIGIN = `${SCHEME}://app`;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
};

const PAGE_CSP = [
  "default-src 'self'",
  // WebAssembly image codecs used by pdf.js.
  "script-src 'self' 'wasm-unsafe-eval'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');

export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}

const notFound = () => new Response(null, { status: 404 });

async function fileResponse(
  path: string,
  range: string | null,
  headers: Record<string, string>,
): Promise<Response> {
  const { size } = await stat(path);
  headers['content-type'] =
    CONTENT_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream';
  headers['accept-ranges'] = 'bytes';
  headers['x-content-type-options'] = 'nosniff';

  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  let start = 0;
  let end = size - 1;
  let status = 200;
  if (match && (match[1] || match[2])) {
    start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
    if (start > end) {
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    }
    status = 206;
    headers['content-range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['content-length'] = String(size === 0 ? 0 : end - start + 1);
  const body = size === 0 ? null : Readable.toWeb(createReadStream(path, { start, end }));
  return new Response(body as ReadableStream | null, { status, headers });
}

/**
 * sorta://app/file/<itemId> serves a scanned file, addressed by ID only, so the
 * page can never ask for an arbitrary path. Everything else is the built UI.
 */
export function handleProtocol(
  store: Store,
  rendererDir: string,
  toJpeg: (item: ItemRecord) => Promise<Buffer>,
  devOrigin?: string,
): void {
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== 'app') return notFound();
    const range = request.headers.get('range');
    try {
      if (url.pathname.startsWith('/file/')) {
        const item = await readableItem(store, decodeURIComponent(url.pathname.slice(6)));
        if (!item) return notFound();
        const headers: Record<string, string> = {
          'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'",
        };
        if (devOrigin) headers['access-control-allow-origin'] = devOrigin;
        if (needsConversion(item.name)) {
          const picture = await toJpeg(item);
          headers['content-type'] = 'image/jpeg';
          headers['content-length'] = String(picture.length);
          return new Response(new Uint8Array(picture), { headers });
        }
        return await fileResponse(item.path, range, headers);
      }
      const path = normalize(join(rendererDir, decodeURIComponent(url.pathname)));
      if (!path.startsWith(rendererDir + sep)) return notFound();
      return await fileResponse(path, range, { 'content-security-policy': PAGE_CSP });
    } catch {
      return notFound();
    }
  });
}
