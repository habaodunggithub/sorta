import {
  COLOR_SAMPLE_SIZE,
  HASH_INPUT_SIZE,
  perceptualHash,
  type ImageFingerprint,
} from '@sorta/core';

async function pixels(bitmap: ImageBitmap, side: number): Promise<Uint8ClampedArray> {
  const small = await createImageBitmap(bitmap, {
    resizeWidth: side,
    resizeHeight: side,
    resizeQuality: 'high',
  });
  const context = new OffscreenCanvas(side, side).getContext('2d')!;
  context.drawImage(small, 0, 0);
  small.close();
  return context.getImageData(0, 0, side, side).data;
}

async function fingerprint(url: string): Promise<ImageFingerprint> {
  const blob = await (await fetch(url)).blob();
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  try {
    const large = await pixels(bitmap, HASH_INPUT_SIZE);
    const gray: number[] = [];
    for (let i = 0; i < large.length; i += 4) {
      gray.push(Math.round(0.299 * large[i]! + 0.587 * large[i + 1]! + 0.114 * large[i + 2]!));
    }
    const color = (await pixels(bitmap, COLOR_SAMPLE_SIZE)).filter((_, i) => i % 4 !== 3);
    return {
      width: bitmap.width,
      height: bitmap.height,
      hash: perceptualHash(gray),
      gray,
      color: Array.from(color),
    };
  } finally {
    bitmap.close();
  }
}

self.onmessage = async (event: MessageEvent<string>) => {
  self.postMessage(await fingerprint(event.data).catch(() => null));
};
