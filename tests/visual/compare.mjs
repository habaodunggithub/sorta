// Pixel comparison of the built renderer against the design prototype, using the
// prototype's own sample files and images. Run `pnpm build` first.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pixelmatch from 'pixelmatch';
import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import { installMockApi } from './mock-api.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const output = join(root, 'tests/visual/output');
const renderer = join(root, 'apps/desktop/out/renderer');
const design = join(root, 'design/Sorta_Transparent_Logo.html');
const viewport = { width: 1440, height: 900 };

const html = readFileSync(design, 'utf8');
const sample = (name) =>
  Buffer.from(html.match(new RegExp(`"${name}": "data:image/jpeg;base64,([^"]+)"`))[1], 'base64');

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
};
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://x').pathname;
  try {
    const art = path.match(/^\/sample\/(\w+)$/)?.[1];
    const body = art ? sample(art) : readFileSync(join(renderer, path));
    response.writeHead(200, { 'content-type': art ? 'image/jpeg' : types[extname(path)] });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

// The prototype asks for Inter first; give it the same font file the app bundles.
const font = readdirSync(join(renderer, 'assets')).find((f) => /^inter-latin-wght-normal/.test(f));
const fontData = readFileSync(join(renderer, 'assets', font)).toString('base64');
const prototypeFrame = `
  @font-face { font-family: Inter; font-weight: 100 900;
    src: url(data:font/woff2;base64,${fontData}) format('woff2'); }
  .labtop, .labfoot { display: none !important; }
  .lab { max-width: none !important; padding: 0 !important; }
  .stage { min-height: 0 !important; }
  .app { border-radius: 0 !important; box-shadow: none !important; min-height: 100vh !important; }
  .app::before, .app::after, .app .overlay, .app .toast { position: fixed !important; }
`;

const click = (selector) => (page) => page.click(selector);
const nav = (label) => click(`.nav button:has-text("${label}")`);
const press =
  (...keys) =>
  async (page) => {
    for (const key of keys) await page.keyboard.press(key);
  };

/**
 * The only places where the app's wording intentionally differs from the
 * prototype's demo wording. Applied to the prototype before comparing, so that
 * every remaining difference is a defect.
 */
function removeDemoWording() {
  const replace = (selector, from, to) => {
    for (const element of document.querySelectorAll(selector)) {
      element.innerHTML = element.innerHTML.replace(from, to);
    }
  };
  replace('.footer span:first-child', 'demo files', 'files');
  replace('.hint', 'Demo only', 'Estimated');
  // The sample document's subtitle stands for text the app reads from real files.
  for (const element of document.querySelectorAll('.docpreview p')) element.remove();
  const about = document.querySelector('.modal[aria-label="About Sorta"]');
  if (about) {
    about.querySelector('.sourcebtn').remove();
    about.querySelector('.primary').textContent = 'Reset session';
    const paragraph = about.querySelector('p');
    const image = paragraph.querySelector('img').outerHTML;
    paragraph.innerHTML =
      `${image}<strong>Sorta</strong> · Meadow Liquid Glass<br>` +
      'Your files are processed on this device and never uploaded.';
  }
}

/** Each scenario is driven the same way in both pages. */
const scenarios = [
  { name: 'swipe', steps: [], limit: 0.05 },
  { name: 'similar', steps: [nav('Similar')], limit: 0.05 },
  { name: 'decided', steps: [press('ArrowRight', 'ArrowRight')], limit: 0.05 },
  {
    name: 'review',
    steps: [press('ArrowLeft', 'ArrowRight', 'ArrowLeft'), nav('Review')],
    limit: 0.05,
  },
  { name: 'about', steps: [click('button[title*="ettings"]')], limit: 0.05 },
];

async function capture(page, steps, adjust) {
  await page.waitForTimeout(400);
  for (const step of steps) {
    await step(page);
    await page.waitForTimeout(150);
  }
  if (adjust) await page.evaluate(adjust);
  // Let toasts and transitions finish.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(2200);
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(300);
  return PNG.sync.read(await page.screenshot({ animations: 'disabled' }));
}

mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
let failed = false;

for (const scenario of scenarios) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  const prototype = await context.newPage();
  await prototype.goto(pathToFileURL(design).href);
  await prototype.addStyleTag({ content: prototypeFrame });
  const expected = await capture(prototype, scenario.steps, removeDemoWording);

  const app = await context.newPage();
  const errors = [];
  app.on('pageerror', (error) => errors.push(error.message));
  await app.addInitScript(installMockApi);
  await app.goto(`${origin}/index.html`);
  const actual = await capture(app, scenario.steps);

  const { width, height } = expected;
  const diff = new PNG({ width, height });
  const different = pixelmatch(expected.data, actual.data, diff.data, width, height, {
    threshold: 0.1,
  });
  const percent = (different / (width * height)) * 100;
  for (const [suffix, image] of Object.entries({ design: expected, app: actual, diff })) {
    writeFileSync(join(output, `${scenario.name}-${suffix}.png`), PNG.sync.write(image));
  }
  const ok = percent <= scenario.limit && errors.length === 0;
  failed ||= !ok;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${scenario.name.padEnd(8)} ${percent.toFixed(3)}% differs ` +
      `(limit ${scenario.limit}%) ${errors.join('; ')}`,
  );
  await context.close();
}

await browser.close();
server.close();
process.exit(failed ? 1 : 0);
