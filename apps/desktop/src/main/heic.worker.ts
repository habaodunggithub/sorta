import { readFile } from 'node:fs/promises';
import { parentPort } from 'node:worker_threads';
import { decodeHeic } from './heic';

parentPort!.on('message', async (path: string) => {
  try {
    const bitmap = await decodeHeic(await readFile(path));
    parentPort!.postMessage({ bitmap }, [bitmap.data.buffer as ArrayBuffer]);
  } catch (error) {
    parentPort!.postMessage({ error: String(error) });
  }
});
