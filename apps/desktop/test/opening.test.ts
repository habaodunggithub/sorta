import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import type { Worker } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import type { ItemRecord } from '../src/main/db';
import { decodeHeic } from '../src/main/heic';
import { childEnvironment, parseMimeApps } from '../src/main/openWith';
import { needsConversion, Pictures } from '../src/main/pictures';

const item = (path: string): ItemRecord =>
  ({ id: path, path, mtimeNs: '1', size: 1 }) as ItemRecord;

/** A worker that answers each path when told to. */
function fakeWorker(asked: string[]) {
  const worker = Object.assign(new EventEmitter(), {
    postMessage: (path: string) => {
      asked.push(path);
      queueMicrotask(() =>
        worker.emit(
          'message',
          path === 'bad' ? { error: 'broken' } : { bitmap: { data: path, width: 1, height: 1 } },
        ),
      );
    },
    terminate: () => Promise.resolve(0),
  });
  return worker as unknown as Worker;
}

describe('HEIC', () => {
  it('decodes a picture and rejects what is not one', async () => {
    const file = readFileSync(new URL('./fixtures/sample.heic', import.meta.url));
    const bitmap = await decodeHeic(file);
    expect(bitmap).toMatchObject({ width: 1200, height: 900 });
    expect(bitmap.data).toHaveLength(1200 * 900 * 4);
    // The orange disc in the middle, stored blue first.
    const middle = (450 * 1200 + 600) * 4;
    expect(bitmap.data[middle]!).toBeLessThan(80);
    expect(bitmap.data[middle + 2]!).toBeGreaterThan(200);
    await expect(decodeHeic(Buffer.from('not a picture'))).rejects.toThrow();
  });

  it('converts each file once, the latest request first', async () => {
    const asked: string[] = [];
    const pictures = new Pictures(
      () => fakeWorker(asked),
      (bitmap) => Buffer.from(String(bitmap.data)),
    );
    const results = await Promise.all(
      ['a', 'b', 'c', 'c'].map((path) => pictures.jpeg(item(path))),
    );
    expect(results.map(String)).toEqual(['a', 'b', 'c', 'c']);
    expect(asked).toEqual(['a', 'c', 'b']);
    await pictures.jpeg(item('b'));
    expect(asked).toHaveLength(3);
    await expect(pictures.jpeg(item('bad'))).rejects.toThrow('broken');
    expect(needsConversion('IMG_1.HEIC')).toBe(true);
    expect(needsConversion('IMG_1.jpg')).toBe(false);
  });
});

describe('opening with another application', () => {
  it('reads the registered applications, default first', () => {
    const output = [
      'Default application for "image/heif": b.desktop',
      'Registered applications:',
      '\ta.desktop',
      '\tb.desktop',
      'Recommended applications:',
      '\ta.desktop',
      '',
    ].join('\n');
    expect(parseMimeApps(output)).toEqual([
      { id: 'b.desktop', isDefault: true },
      { id: 'a.desktop', isDefault: false },
    ]);
    expect(parseMimeApps('No default applications for "x/y"\n')).toEqual([]);
  });

  it('does not pass the AppImage folders on to other programs', () => {
    const env = childEnvironment({
      APPDIR: '/tmp/.mount_x',
      PATH: '/tmp/.mount_x:/tmp/.mount_x/usr/sbin:/usr/bin',
      LD_LIBRARY_PATH: '/tmp/.mount_x/usr/lib',
      XDG_DATA_DIRS: '/tmp/.mount_x/usr/share/:/usr/share/',
      HOME: '/home/me',
    });
    expect(env).toEqual({ PATH: '/usr/bin', XDG_DATA_DIRS: '/usr/share/', HOME: '/home/me' });
    expect(childEnvironment({ PATH: '/usr/bin' })).toEqual({ PATH: '/usr/bin' });
  });
});
