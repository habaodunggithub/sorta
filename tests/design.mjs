// Reads sample data out of the design prototype, so tests and the app share one source.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const designFile = join(
  dirname(fileURLToPath(import.meta.url)),
  '../design/new-design-4.4/Sorta_4.4_Dark_Glass_HD.html',
);

const html = readFileSync(designFile, 'utf8');

/** One of the prototype's sample JPEGs. */
export function sampleImage(name) {
  const found = html.match(new RegExp(`"${name}": ?"data:image/jpeg;base64,([^"]+)"`));
  if (!found) throw new Error(`Design file has no image called ${name}`);
  return Buffer.from(found[1], 'base64');
}

/** The contents of the prototype's sample folder and archives, by file name. */
export function sampleStructures() {
  const source = html.match(/const sampleStructures=(\{[\s\S]*?\n\});/)[1];
  const byId = new Function(`return ${source}`)();
  const names = { 7: 'old-assets.zip', 42: 'locked archive.zip', 43: 'Old project' };
  return Object.fromEntries(
    Object.entries(byId).map(([id, rows]) => [
      names[id],
      rows.map(([path, size]) => ({ path, size, directory: path.endsWith('/') })),
    ]),
  );
}
