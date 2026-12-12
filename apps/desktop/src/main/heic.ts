import libheif from 'libheif-js/wasm-bundle';

/** Larger pictures would need more memory than a preview is worth. */
const MAX_PIXELS = 80_000_000;

/** Pixels in the order Electron expects: blue, green, red, alpha. */
export interface Bitmap {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const decoder = new libheif.HeifDecoder();

/** Chromium cannot read HEIC, so the picture is decoded here. */
export async function decodeHeic(file: Uint8Array): Promise<Bitmap> {
  const images = decoder.decode(file);
  try {
    const image = images.find((candidate) => candidate.is_primary()) ?? images[0];
    if (!image) throw new Error('No picture in this file');
    const width = image.get_width();
    const height = image.get_height();
    if (width * height > MAX_PIXELS) throw new Error('Picture is too large');

    const data = new Uint8ClampedArray(width * height * 4);
    await new Promise<void>((resolve, reject) =>
      image.display({ data, width, height }, (result) =>
        result ? resolve() : reject(new Error('The picture could not be decoded')),
      ),
    );
    for (let i = 0; i < data.length; i += 4) {
      const red = data[i]!;
      data[i] = data[i + 2]!;
      data[i + 2] = red;
    }
    return { data, width, height };
  } finally {
    images.forEach((image) => image.free());
  }
}
