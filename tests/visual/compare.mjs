// Pixel comparison of the built renderer against the design prototype, using the
// prototype's own sample files and images. Run `pnpm build` first.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pixelmatch from 'pixelmatch';
import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import { designFile, sampleImage, sampleStructures } from '../design.mjs';
import { installMockApi } from './mock-api.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const output = join(root, 'tests/visual/output');
const renderer = join(root, 'apps/desktop/out/renderer');
const viewport = { width: 1440, height: 900 };
/** Share of differing pixels allowed, in percent. */
const LIMIT = 0.05;

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://x').pathname;
  try {
    const art = path.match(/^\/sample\/(meadow|coast|dune|similar\d)$/)?.[1];
    const body = art ? sampleImage(art) : readFileSync(join(renderer, path));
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
  .app::before, .app::after, .app .toast { position: fixed !important; }
`;

// What the owner changed in the design is applied to both sides.
const sources = join(root, 'apps/desktop/src/renderer/src');
const ownerStyles = readFileSync(join(sources, 'styles/owner.css'), 'utf8');
const ownIcons = JSON.parse(readFileSync(join(sources, 'components/ownIcons.json'), 'utf8'));

const click = (selector) => (page) => page.click(selector);
const nav = (label) => click(`.nav button:has-text("${label}")`);
// The app also lays out the next card, hidden, under the top one.
const button = (label) => click(`button:has-text("${label}"):visible`);
const settings = click('button[title="Settings"]');
const press =
  (...keys) =>
  async (page) => {
    for (const key of keys) await page.keyboard.press(key);
  };
const times = (count, key) => press(...Array(count).fill(key));
const dark = [settings, click('.setting-row input'), click('button[aria-label="Close"]')];
const mark = [press('ArrowLeft', 'ArrowRight', 'ArrowRight', 'ArrowLeft'), nav('Review')];

/**
 * The only places where the app's wording intentionally differs from the
 * prototype's demo wording. Applied to the prototype before comparing, so that
 * every remaining difference is a defect.
 */
function removeDemoWording() {
  const all = (selector) => [...document.querySelectorAll(selector)];
  const replace = (selector, from, to) => {
    for (const element of all(selector)) {
      element.innerHTML = element.innerHTML.replace(from, to);
    }
  };
  replace('.footer span:first-child', 'demo files', 'files');
  replace('.hint', 'demo only', 'estimated');
  // The sample document's subtitle stands for text the app reads from real files.
  for (const element of all('.docpreview p')) element.remove();
  replace('.demo-label', 'Prototype · no real file access', 'Everything stays on this device.');
  replace('.drop-target p', 'a sample folder to try Sorta', 'a folder from your computer');
  replace('.container-preview p', 'sample files', 'files');
  replace('.preview p', 'Audio preview · demo', 'Audio preview');

  const modal = document.querySelector('.modal');
  if (!modal) return;
  const label = modal.getAttribute('aria-label');
  if (label === 'Manage sources') {
    replace('.source-row small', 'sample files', 'files');
    // Subfolders are not files, so the app does not count them.
    replace('.source-row small', '5 files', '4 files');
    for (const element of all('.modal > p.demo-label')) element.remove();
    replace('.modal > .primary', ' (demo)', '');
  }
  if (label === 'Move to Trash?') replace('.modal p', 'simulated Trash', 'your system Trash');
  if (label === 'Similarity groups') {
    replace('.modal p', ' Sample groups below are illustrative.', '');
    replace('.modal .sourcebtn', 'images', 'files');
    replace('.modal .sourcebtn', 'Exact duplicate candidates', 'Near duplicates');
  }
  if (label === 'Compare files') {
    for (const column of all('.compare-grid > div')) {
      const image = column.querySelector('img');
      const text = column.querySelector('p');
      text.innerHTML = text.innerHTML.replace(
        'sample resolution',
        `${image.naturalWidth} × ${image.naturalHeight}`,
      );
    }
  }
  if (document.querySelector('.preview-meta')) {
    const image = document.querySelector('.preview-modal img');
    replace('.meta-row b', 'Sample image', `${image.naturalWidth} × ${image.naturalHeight}`);
    replace('.preview-meta .demo-label', /.*/, modal.querySelector('h3').textContent);
  }
  if (label === 'Settings') {
    replace('.setting-row small', 'Clear demo decisions', 'Clear decisions');
    all('.setting-row')
      .find((row) => row.textContent.includes('Preview design states'))
      .remove();
    replace(
      '.modal p',
      'Local-first interactive design prototype.',
      'Local-first. Your files never leave this device.',
    );
  }
  if (label === 'Container structure') {
    modal.setAttribute('aria-label', 'Old project');
    replace('.structure-badge', 'Sample data', 'Local folder');
    replace('.structure-footer small', /.*/, 'Local metadata only · never uploaded.');
  }
}

/** Each scenario is driven the same way in both pages, unless noted. */
const scenarios = [
  { name: 'swipe', steps: [] },
  { name: 'swipe-dark', steps: dark },
  { name: 'document', steps: [press('ArrowRight')] },
  { name: 'folder-card', steps: [times(4, 'Space')] },
  { name: 'inspector', steps: [times(4, 'Space'), button('Browse contents')] },
  { name: 'unavailable', steps: [times(15, 'Space')] },
  { name: 'audio', steps: [times(16, 'Space')] },
  { name: 'finished', steps: [times(21, 'Space')] },
  { name: 'preview', steps: [click('.filecard:not(.under) .fileinfo .iconbtn')] },
  { name: 'similar', steps: [nav('Similar')] },
  { name: 'similar-dark', steps: [...dark, nav('Similar')] },
  { name: 'compare', steps: [nav('Similar'), button('Compare 2 files')] },
  { name: 'groups', steps: [nav('Similar'), button('Find groups')] },
  { name: 'review', steps: mark },
  { name: 'confirm', steps: [...mark, button('Confirm (')] },
  { name: 'sources', steps: [click('.sourcebox > .sourcebtn:first-child')] },
  { name: 'type-menu', steps: [click('.sourcebox .filter')] },
  {
    name: 'filters-dark',
    steps: [...dark, button('Sort & filters')],
    // The owner replaced the three system controls; the rest of the dialog must match.
    mask: ['.modal select, .modal input', '.modal .field'],
  },
  { name: 'settings', steps: [settings] },
  { name: 'welcome', steps: [], prototypeSteps: [settings, button('First launch')], empty: true },
];

async function capture(page, steps, adjust, mask) {
  await page.waitForTimeout(500);
  for (const step of steps) {
    await step(page);
    await page.waitForTimeout(200);
  }
  if (adjust) await page.evaluate(adjust);
  // Both sides size cards from what they measured last; make them measure the final page.
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  // Let toasts, layout passes and transitions finish.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(2200);
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(300);
  return PNG.sync.read(
    await page.screenshot({ animations: 'disabled', mask: mask ? [page.locator(mask)] : [] }),
  );
}

mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const structures = sampleStructures();
const only = process.argv.slice(2);
let failed = false;

for (const scenario of scenarios) {
  if (only.length && !only.includes(scenario.name)) continue;
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  try {
    const prototype = await context.newPage();
    await prototype.goto(pathToFileURL(designFile).href);
    await prototype.addStyleTag({ content: prototypeFrame + ownerStyles });
    await prototype.evaluate((icon) => {
      // The prototype redraws the sidebar on every change, so keep replacing its icon.
      const swap = () => {
        const svg = document.querySelector('.filtersbtn svg');
        if (svg && !svg.dataset.own) {
          svg.dataset.own = '1';
          svg.innerHTML = icon;
        }
      };
      new MutationObserver(swap).observe(document.body, { childList: true, subtree: true });
      swap();
    }, ownIcons.sliders);
    const expected = await capture(
      prototype,
      scenario.prototypeSteps ?? scenario.steps,
      removeDemoWording,
      scenario.mask?.[0],
    );

    const app = await context.newPage();
    const errors = [];
    app.on('pageerror', (error) => errors.push(error.message));
    await app.addInitScript(installMockApi, { structures, empty: scenario.empty });
    await app.goto(`${origin}/index.html`);
    const actual = await capture(app, scenario.steps, undefined, scenario.mask?.[1]);

    const { width, height } = expected;
    const diff = new PNG({ width, height });
    const different = pixelmatch(expected.data, actual.data, diff.data, width, height, {
      threshold: 0.1,
    });
    const share = (different / (width * height)) * 100;
    for (const [suffix, image] of Object.entries({ design: expected, app: actual, diff })) {
      writeFileSync(join(output, `${scenario.name}-${suffix}.png`), PNG.sync.write(image));
    }
    const ok = share <= LIMIT && errors.length === 0;
    failed ||= !ok;
    console.log(
      `${ok ? 'ok  ' : 'FAIL'} ${scenario.name.padEnd(12)} ${share.toFixed(3)}% differs ` +
        `(limit ${LIMIT}%) ${errors.join('; ')}`,
    );
  } catch (error) {
    failed = true;
    console.log(`FAIL ${scenario.name.padEnd(12)} ${error.message.split('\n')[0]}`);
  }
  await context.close();
}

await browser.close();
server.close();
process.exit(failed ? 1 : 0);
