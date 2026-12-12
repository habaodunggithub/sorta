import type { Worker } from 'node:worker_threads';
import type { Bitmap } from './heic';
import type { ItemRecord } from './db';

const FILE_LIMIT = 100 * 1024 * 1024;
const CACHE_LIMIT = 160 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

interface Job {
  item: ItemRecord;
  resolve: (picture: Buffer) => void;
  reject: (error: Error) => void;
}

export const needsConversion = (name: string): boolean => /\.(heic|heif)$/i.test(name);

/**
 * Turns HEIC files into JPEG in a worker, one at a time, keeping the recent ones.
 * The newest request goes first: it is the one on screen.
 */
export class Pictures {
  private readonly cache = new Map<string, Buffer>();
  private readonly pending = new Map<string, Promise<Buffer>>();
  private readonly queue: Job[] = [];
  private cached = 0;
  private busy = false;
  private worker?: Worker;

  constructor(
    private readonly createWorker: () => Worker,
    private readonly encode: (bitmap: Bitmap) => Buffer,
  ) {}

  jpeg(item: ItemRecord): Promise<Buffer> {
    const key = `${item.id}:${item.mtimeNs}:${item.size}`;
    const known = this.cache.get(key);
    if (known) {
      // Re-inserting keeps the map in order of last use.
      this.cache.delete(key);
      this.cache.set(key, known);
      return Promise.resolve(known);
    }
    let result = this.pending.get(key);
    if (!result) {
      if (item.size > FILE_LIMIT) return Promise.reject(new Error('File is too large'));
      result = new Promise<Buffer>((resolve, reject) => {
        this.queue.push({ item, resolve, reject });
        void this.next();
      })
        .then((picture) => this.remember(key, picture))
        .finally(() => this.pending.delete(key));
      this.pending.set(key, result);
    }
    return result;
  }

  close(): void {
    void this.worker?.terminate();
    this.worker = undefined;
  }

  private remember(key: string, picture: Buffer): Buffer {
    this.cache.set(key, picture);
    this.cached += picture.length;
    for (const [oldest, value] of this.cache) {
      if (this.cached <= CACHE_LIMIT || oldest === key) break;
      this.cache.delete(oldest);
      this.cached -= value.length;
    }
    return picture;
  }

  private async next(): Promise<void> {
    if (this.busy) return;
    const job = this.queue.pop();
    if (!job) return;
    this.busy = true;
    try {
      job.resolve(this.encode(await this.decode(job.item.path)));
    } catch (error) {
      job.reject(error as Error);
    }
    this.busy = false;
    void this.next();
  }

  private decode(path: string): Promise<Bitmap> {
    const worker = (this.worker ??= this.createWorker());
    return new Promise((resolve, reject) => {
      const done = () => {
        clearTimeout(timer);
        worker.off('message', onMessage);
        worker.off('error', onError);
      };
      // A decoder that crashed or hangs is replaced for the next picture.
      const abandon = (error: Error) => {
        done();
        this.close();
        reject(error);
      };
      const onMessage = (reply: { bitmap?: Bitmap; error?: string }) => {
        done();
        if (reply.bitmap) resolve(reply.bitmap);
        else reject(new Error(reply.error));
      };
      const onError = (error: Error) => abandon(error);
      const timer = setTimeout(() => abandon(new Error('Decoding took too long')), TIMEOUT_MS);
      worker.on('message', onMessage);
      worker.on('error', onError);
      worker.postMessage(path);
    });
  }
}
