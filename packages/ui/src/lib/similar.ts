import {
  buildGroups,
  type DataItem,
  type ImageFingerprint,
  type SimilarityGroup,
} from '@sorta/core';

/** Larger images are not decoded for comparison. */
const IMAGE_LIMIT = 100 * 1024 * 1024;

export interface Progress {
  done: number;
  total: number;
}

function ask(worker: Worker, url: string): Promise<ImageFingerprint | null> {
  return new Promise((resolve) => {
    worker.onmessage = (event) => resolve(event.data);
    worker.onerror = () => resolve(null);
    worker.postMessage(url);
  });
}

export async function findGroups(
  items: DataItem[],
  signal: AbortSignal,
  onProgress: (progress: Progress) => void,
): Promise<SimilarityGroup[]> {
  const exact = await window.sorta.exactDuplicates(items.map((i) => i.id));
  const images = items.filter((i) => i.kind === 'image' && i.size <= IMAGE_LIMIT);
  const cached = await window.sorta.fingerprints(images.map((i) => i.id));
  const prints = new Map(Object.entries(cached));
  const missing = images.filter((i) => !prints.has(i.id));
  if (missing.length > 0) {
    const worker = new Worker(new URL('./fingerprint.worker.ts', import.meta.url), {
      type: 'module',
    });
    try {
      for (const [done, item] of missing.entries()) {
        signal.throwIfAborted();
        onProgress({ done, total: missing.length });
        const url = window.sorta.device?.thumbUrl(item.id) ?? window.sorta.fileUrl(item.id);
        const print = await ask(worker, url);
        if (!print) continue;
        prints.set(item.id, (await window.sorta.saveFingerprint(item.id, print)) ?? print);
      }
    } finally {
      worker.terminate();
    }
  }
  signal.throwIfAborted();
  return buildGroups(items, exact, prints);
}
